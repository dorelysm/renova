// Dominio de donaciones (RF-28, RF-29). Funciones puras sobre un ejecutor {query(sql, params)}.
// Sin imports para poder probarlas con PGlite desde node (scripts/test-donaciones.mjs).
// registrarAporte abre su propia transacción: pasar un cliente dedicado (pool.connect()), no el pool.
// La atribución por hito (RF-30) NO se escribe aquí: aportes.ts la calcula al leer
// (proporcional al aporte) y la libera de hitos la registra al liberar fondos.

export type Ejecutor = {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[] }>; // eslint-disable-line @typescript-eslint/no-explicit-any
};

const EPS = 1e-9;

/** Minutos que un aporte 'pendiente' (enviado o por enviar) reserva cupo en la meta. */
export const MIN_RESERVA = 15;

/** Error de regla de negocio de aportes (mensaje apto para el usuario). */
export class ErrorAporte extends Error {}
/** La campaña no permite calcular su meta; el mensaje se puede mostrar al usuario. */
export class ErrorMeta extends Error {}
const r7 = (n: number) => Math.round(n * 1e7) / 1e7;

/** COP -> USDC con tasa congelada (mismo cálculo y redondeo que copToUsdc del cliente Trustless Work). */
function aUsdc(cop: number, tasa: number): number {
  return r7(cop / tasa);
}

/** Suma de aportes confirmados (USDC). */
export async function montoFondeado(ex: Ejecutor, campanaId: string): Promise<number> {
  const r = await ex.query(
    "SELECT COALESCE(SUM(monto_usdc), 0) AS t FROM aporte WHERE campana_id = $1 AND estado = 'confirmado'",
    [campanaId],
  );
  return r7(Number(r.rows[0].t));
}

/**
 * Confirmados + pendientes recientes (reservan cupo mientras llega la confirmación).
 * `excluirHash` omite el propio aporte al re-evaluarlo.
 */
export async function montoComprometido(ex: Ejecutor, campanaId: string, ahora: Date = new Date(), excluirHash: string | null = null): Promise<number> {
  const r = await ex.query(
    `SELECT COALESCE(SUM(monto_usdc), 0) AS t FROM aporte
      WHERE campana_id = $1
        AND (estado = 'confirmado' OR (estado = 'pendiente' AND fecha > $2::timestamptz - make_interval(mins => $4::int)))
        AND ($3::text IS NULL OR tx_hash <> $3::text)`,
    [campanaId, ahora.toISOString(), excluirHash, MIN_RESERVA],
  );
  return r7(Number(r.rows[0].t));
}

/** Meta de fondeo en USDC: suma de los hitos convertidos con la tasa congelada (coincide con el escrow). */
export async function metaUsdc(ex: Ejecutor, campanaId: string): Promise<number> {
  const c = await ex.query("SELECT presupuesto, tasa_cop_usdc AS tasa FROM campana WHERE id = $1", [campanaId]);
  if (!c.rows[0]) throw new ErrorMeta("Campaña no encontrada.");
  const tasa = Number(c.rows[0].tasa);
  if (!Number.isFinite(tasa) || tasa <= 0) throw new ErrorMeta("La campaña no tiene una tasa COP/USDC congelada.");
  const h = await ex.query("SELECT monto FROM hito WHERE campana_id = $1", [campanaId]);
  if (!h.rows.length) return aUsdc(Number(c.rows[0].presupuesto), tasa);
  return r7(h.rows.reduce((s, x) => s + aUsdc(Number(x.monto), tasa), 0));
}

export function restante(meta: number, fondeado: number): number {
  return Math.max(0, r7(meta - fondeado));
}

export type Resumen = { meta: number; fondeado: number; restante: number };
export type ResultadoAporte = ({ ok: true } & Resumen) | { ok: false; error: string };

/** Monto válido: número > 0 con hasta 7 decimales (precisión de Stellar). */
export function montoValido(monto: unknown): monto is number {
  return typeof monto === "number" && Number.isFinite(monto) && monto > 0 && Number(monto.toFixed(7)) === monto;
}

/**
 * ¿Se puede aportar `monto` ahora? Campaña publicada, plazo vigente, monto válido y sin pasar el restante
 * (el restante descuenta confirmados Y pendientes recientes). Para que sea fiable ante concurrencia,
 * llamar dentro de la transacción con la campaña bloqueada (reservarAporte lo hace).
 */
export async function puedeAportar(
  ex: Ejecutor,
  campanaId: string,
  monto: unknown,
  ahora: Date = new Date(),
  excluirHash: string | null = null,
): Promise<ResultadoAporte> {
  const c = await ex.query("SELECT estado, plazo_financiacion FROM campana WHERE id = $1", [campanaId]);
  const f = c.rows[0];
  if (!f) return { ok: false, error: "Campaña no encontrada." };
  if (f.estado !== "publicada") return { ok: false, error: "La campaña no está abierta a aportes." };
  if (!f.plazo_financiacion || new Date(f.plazo_financiacion).getTime() <= ahora.getTime()) {
    return { ok: false, error: "El plazo de financiación de la campaña terminó." };
  }
  if (!montoValido(monto)) return { ok: false, error: "El monto debe ser mayor que cero y tener hasta 7 decimales." };
  let meta: number;
  try {
    meta = await metaUsdc(ex, campanaId);
  } catch (e) {
    if (!(e instanceof ErrorMeta)) console.error("[meta]", e);
    return { ok: false, error: e instanceof ErrorMeta ? e.message : "No se pudo calcular la meta." };
  }
  const fondeado = await montoComprometido(ex, campanaId, ahora, excluirHash);
  const resto = restante(meta, fondeado);
  if (monto > resto + EPS) {
    return { ok: false, error: `El monto supera lo que falta por financiar (${resto} USDC).` };
  }
  return { ok: true, meta, fondeado, restante: resto };
}

export type AporteRegistrado = {
  id: string;
  campanaId: string;
  monto: number;
  txHash: string;
  anonimo: boolean;
  estado: string;
  /** true si ya existía como confirmado (reintento): no se duplicó. */
  repetido: boolean;
  /** true si este aporte hizo que la campaña pasara a en_ejecucion. */
  metaAlcanzada: boolean;
};

/** `previo`: ya había una fila 'pendiente' con ese tx_hash (es un reintento; una 'fallido' cuenta como primer envío). */
export type Reserva = { id: string; estado: "pendiente" | "confirmado"; repetido: boolean; previo: boolean };

async function conTransaccion<T>(ex: Ejecutor, fn: () => Promise<T>): Promise<T> {
  await ex.query("BEGIN");
  try {
    const r = await fn();
    await ex.query("COMMIT");
    return r;
  } catch (e) {
    try { await ex.query("ROLLBACK"); } catch { /* conservar el error original */ }
    throw e;
  }
}

/**
 * Paso 1 (ANTES de enviar la transacción): registra el aporte como 'pendiente'. Bajo SELECT ... FOR UPDATE
 * de la campaña vuelve a validar estado, plazo y restante (contando pendientes recientes), así dos
 * aportes simultáneos no pueden pasar la meta. Idempotente por tx_hash.
 * Lanza ErrorAporte si no cabe o si el hash pertenece a otro aporte.
 */
export async function reservarAporte(
  ex: Ejecutor,
  p: { campanaId: string; donadorId: string; monto: number | string; txHash: string; anonimo: boolean; ahora?: Date },
): Promise<Reserva> {
  if (!p.txHash || typeof p.txHash !== "string") throw new ErrorAporte("Falta el hash de la transacción.");
  const monto = Number(p.monto);
  if (!montoValido(monto)) throw new ErrorAporte("Monto no válido.");
  const ahora = p.ahora ?? new Date();
  return conTransaccion(ex, async () => {
    const c = await ex.query("SELECT id FROM campana WHERE id = $1 FOR UPDATE", [p.campanaId]);
    if (!c.rows[0]) throw new ErrorAporte("Campaña no encontrada.");
    const previo = (await ex.query(
      `SELECT id, campana_id, donador_id, estado,
              (fecha > $2::timestamptz - make_interval(mins => $3::int)) AS fresco
         FROM aporte WHERE tx_hash = $1`,
      [p.txHash, ahora.toISOString(), MIN_RESERVA],
    )).rows[0];
    if (previo) {
      if (previo.campana_id !== p.campanaId || previo.donador_id !== p.donadorId) {
        throw new ErrorAporte("Ese hash de transacción ya está registrado en otro aporte.");
      }
      if (previo.estado === "confirmado") return { id: previo.id, estado: "confirmado" as const, repetido: true, previo: false };
      if (previo.estado === "pendiente" && previo.fresco) return { id: previo.id, estado: "pendiente" as const, repetido: true, previo: true };
    }
    // Nuevo, fallido o pendiente vencido: debe caber (sin contar su propia fila).
    const v = await puedeAportar(ex, p.campanaId, monto, ahora, p.txHash);
    if (!v.ok) throw new ErrorAporte(v.error);
    let id: string;
    if (previo) {
      id = (await ex.query(
        "UPDATE aporte SET estado = 'pendiente', monto_usdc = $2, anonimo = $3, fecha = $4::timestamptz WHERE id = $1 RETURNING id",
        [previo.id, String(p.monto), p.anonimo, ahora.toISOString()],
      )).rows[0].id;
    } else {
      id = (await ex.query(
        `INSERT INTO aporte (campana_id, donador_id, monto_usdc, tx_hash, anonimo, estado, fecha)
         VALUES ($1,$2,$3,$4,$5,'pendiente',$6::timestamptz) RETURNING id`,
        [p.campanaId, p.donadorId, String(p.monto), p.txHash, p.anonimo, ahora.toISOString()],
      )).rows[0].id;
    }
    return { id, estado: "pendiente" as const, repetido: false, previo: previo?.estado === "pendiente" };
  });
}

/**
 * Paso 3 (tras confirmar en la red): pasa el aporte a 'confirmado' y, bajo el mismo bloqueo de la campaña,
 * hace la transición a en_ejecucion si se alcanzó la meta. Idempotente. Acepta venir de pendiente o fallido
 * (la red es la fuente de verdad: si la transacción tuvo éxito, el aporte existe).
 */
export async function confirmarAporte(ex: Ejecutor, txHash: string): Promise<AporteRegistrado> {
  if (!txHash || typeof txHash !== "string") throw new ErrorAporte("Falta el hash de la transacción.");
  return conTransaccion(ex, async () => {
    const a0 = (await ex.query("SELECT campana_id FROM aporte WHERE tx_hash = $1", [txHash])).rows[0];
    if (!a0) throw new ErrorAporte("Aporte no encontrado.");
    // Bloquea la campaña: serializa el cálculo del total y la transición.
    await ex.query("SELECT id FROM campana WHERE id = $1 FOR UPDATE", [a0.campana_id]);
    const a = (await ex.query("SELECT id, campana_id, monto_usdc, anonimo, estado FROM aporte WHERE tx_hash = $1", [txHash])).rows[0];
    const base = { id: a.id as string, campanaId: a.campana_id as string, monto: Number(a.monto_usdc), txHash, anonimo: a.anonimo as boolean, estado: "confirmado" };
    if (a.estado === "confirmado") return { ...base, repetido: true, metaAlcanzada: false };

    await ex.query("UPDATE aporte SET estado = 'confirmado' WHERE id = $1", [a.id]);
    let metaAlcanzada = false;
    const meta = await metaUsdc(ex, a.campana_id);
    const total = await montoFondeado(ex, a.campana_id);
    if (total + EPS >= meta) {
      const u = await ex.query(
        "UPDATE campana SET estado = 'en_ejecucion' WHERE id = $1 AND estado = 'publicada' RETURNING id",
        [a.campana_id],
      );
      if (u.rows[0]) {
        metaAlcanzada = true;
        await ex.query(
          `INSERT INTO historial_estado (campana_id, estado_anterior, estado_nuevo, comentario, usuario_id)
           VALUES ($1,'publicada','en_ejecucion','Meta de financiación alcanzada',NULL)`,
          [a.campana_id],
        );
      }
    }
    return { ...base, repetido: false, metaAlcanzada };
  });
}

/** La red rechazó la transacción de forma definitiva: libera el cupo reservado. Solo afecta a 'pendiente'. */
export async function marcarAporteFallido(ex: Ejecutor, txHash: string): Promise<boolean> {
  const r = await ex.query("UPDATE aporte SET estado = 'fallido' WHERE tx_hash = $1 AND estado = 'pendiente' RETURNING id", [txHash]);
  return Boolean(r.rows[0]);
}

/**
 * Registra un aporte ya enviado a la red como 'confirmado' (reserva + confirmación). Idempotente por tx_hash.
 * Si el total confirmado alcanza la meta, la campaña pasa de publicada a en_ejecucion (SRS v0.3).
 * Lanza ErrorAporte si el hash pertenece a otro aporte o si no cabe en la meta.
 */
export async function registrarAporte(
  ex: Ejecutor,
  p: { campanaId: string; donadorId: string; monto: number | string; txHash: string; anonimo: boolean },
): Promise<AporteRegistrado> {
  await reservarAporte(ex, p);
  return confirmarAporte(ex, p.txHash);
}

export type EstadoRed = "exitosa" | "fallida" | "no_encontrada" | "desconocido" | "monto_distinto";

/** Datos del aporte pendiente para verificar su transferencia en la red. */
export type DatosPendiente = { monto: string; escrowId: string | null; wallet: string | null };

/**
 * Reconcilia aportes 'pendiente' con más de `minSeg` segundos: consulta la red (inyectada) y
 * exitosa -> confirmado; fallida -> fallido; no_encontrada tras MIN_RESERVA minutos -> fallido;
 * monto_distinto -> sigue pendiente (revisión de RS). `consultar` solo debe dar "exitosa" si la transferencia coincide.
 */
export async function reconciliarPendientes(
  ex: Ejecutor,
  consultar: (txHash: string, datos: DatosPendiente) => Promise<EstadoRed>,
  o: { ahora?: Date; minSeg?: number; limite?: number } = {},
): Promise<{ revisados: number; confirmados: number; fallidos: number; sinCambio: number; errores: number }> {
  const ahora = o.ahora ?? new Date();
  const minSeg = o.minSeg ?? 120;
  const filas = (await ex.query(
    `SELECT a.tx_hash, EXTRACT(EPOCH FROM ($1::timestamptz - a.fecha))::int AS edad,
            a.monto_usdc, c.escrow_id, u.wallet
       FROM aporte a
       LEFT JOIN campana c ON c.id = a.campana_id
       LEFT JOIN donador d ON d.id = a.donador_id
       LEFT JOIN usuario u ON u.id = d.usuario_id
      WHERE a.estado = 'pendiente' AND a.fecha <= $1::timestamptz - make_interval(secs => $2::int)
      ORDER BY a.fecha LIMIT $3::int`,
    [ahora.toISOString(), minSeg, o.limite ?? 50],
  )).rows;
  const r = { revisados: filas.length, confirmados: 0, fallidos: 0, sinCambio: 0, errores: 0 };
  for (const f of filas) {
    try {
      const est = await consultar(f.tx_hash, { monto: String(f.monto_usdc), escrowId: f.escrow_id, wallet: f.wallet });
      if (est === "exitosa") { await confirmarAporte(ex, f.tx_hash); r.confirmados++; }
      else if (est === "fallida" || (est === "no_encontrada" && Number(f.edad) >= MIN_RESERVA * 60)) {
        if (await marcarAporteFallido(ex, f.tx_hash)) r.fallidos++; else r.sinCambio++;
      } else {
        if (est === "monto_distinto") console.error("[reconciliar] la transferencia no coincide; revisar:", f.tx_hash);
        r.sinCambio++;
      }
    } catch (e) {
      console.error("[reconciliar]", e instanceof Error ? e.message : e);
      r.errores++;
    }
  }
  return r;
}

/**
 * Deja constancia (auditoría) de que el donador aceptó, antes de firmar, la condición sobre los fondos no liberados
 * (el traslado al Fondo de RS no está implementado). Idempotente por aporte. Devuelve true si insertó.
 */
export async function registrarAceptacionFondo(ex: Ejecutor, aporteId: string, usuarioId: string): Promise<boolean> {
  const r = await ex.query(
    `INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id)
     SELECT $2, 'acepta_fondo_rs', 'aporte', $1
      WHERE NOT EXISTS (SELECT 1 FROM auditoria WHERE accion = 'acepta_fondo_rs' AND entidad = 'aporte' AND entidad_id = $1)
     RETURNING id`,
    [aporteId, usuarioId],
  );
  return Boolean(r.rows[0]);
}

/** Aporte con ese hash (cualquier estado), para reintentos. */
export async function aportePorHash(ex: Ejecutor, txHash: string) {
  const r = await ex.query("SELECT id, campana_id, donador_id, monto_usdc, anonimo, estado FROM aporte WHERE tx_hash = $1", [txHash]);
  return r.rows[0] ?? null;
}
