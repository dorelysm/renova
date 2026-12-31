// Liberación de fondos por hito (Trustless Work). Funciones de dominio puras con ejecutor inyectado.
// Secuencia on-chain: (a) grupo marca 'Completed', (b) RS aprueba, (c) RS libera.
// El estado de (a) y (b) se deja en `auditoria` (acciones 'completar_hito:<hash>' y 'aprobar_hito_escrow:<hash>').
import type { Ejecutor } from "./campanas";

/** Error de regla de negocio (mensaje apto para el usuario). */
export class ErrorLiberacion extends Error {}

export const ACCION_COMPLETAR = "completar_hito";
export const ACCION_APROBAR = "aprobar_hito_escrow";
export const ACCION_LIBERAR = "liberar_hito";

export type DatosHitoEscrow = {
  hitoId: string;
  campanaId: string;
  campanaEstado: string;
  hitoEstado: string;
  escrowId: string | null;
  grupoUsuarioId: string;
  /** Posición del hito en el escrow (base 0, por orden). */
  indice: number;
};

export async function datosHitoEscrow(db: Ejecutor, hitoId: string): Promise<DatosHitoEscrow> {
  const r = (await db.query(
    `SELECT h.id, h.estado AS hito_estado, c.id AS campana_id, c.estado AS campana_estado, c.escrow_id,
            g.usuario_id AS grupo_usuario_id,
            (SELECT count(*)::int FROM hito x WHERE x.campana_id = h.campana_id AND x.orden < h.orden) AS indice
       FROM hito h JOIN campana c ON c.id = h.campana_id JOIN grupo g ON g.id = c.grupo_id
      WHERE h.id = $1`, [hitoId],
  )).rows[0];
  if (!r) throw new ErrorLiberacion("Hito no encontrado.");
  return {
    hitoId: r.id, campanaId: r.campana_id, campanaEstado: r.campana_estado, hitoEstado: r.hito_estado,
    escrowId: r.escrow_id ?? null, grupoUsuarioId: r.grupo_usuario_id, indice: Number(r.indice),
  };
}

function exigirEscrowEnEjecucion(d: DatosHitoEscrow): string {
  if (!d.escrowId) throw new ErrorLiberacion("La campaña aún no tiene escrow desplegado.");
  if (d.campanaEstado === "cancelada") throw new ErrorLiberacion("La campaña está cancelada; ya no se liberan fondos.");
  if (d.campanaEstado !== "en_ejecucion") {
    throw new ErrorLiberacion("La campaña aún no está totalmente fondeada (en ejecución); no se pueden mover fondos del escrow.");
  }
  return d.escrowId;
}

/**
 * Texto de evidencia para Trustless Work: solo el hash SHA-256 (RNF-01, issue #24). La descripción que escribe el
 * grupo es texto libre y no se escribe en la cadena; se queda en la base de datos.
 */
export async function evidenciaParaEscrow(db: Ejecutor, hitoId: string): Promise<string> {
  const e = (await db.query(
    "SELECT sha256 FROM evidencia WHERE hito_id = $1 AND estado <> 'rechazada' ORDER BY fecha DESC LIMIT 1", [hitoId],
  )).rows[0];
  if (!e) throw new ErrorLiberacion("El hito no tiene evidencia.");
  return `sha256:${e.sha256 ?? "sin-hash"}`;
}

export async function accionRegistrada(db: Ejecutor, hitoId: string, accion: string): Promise<string | null> {
  const r = (await db.query(
    "SELECT accion FROM auditoria WHERE entidad = 'hito' AND entidad_id = $1 AND accion LIKE $2 LIMIT 1", [hitoId, `${accion}:%`],
  )).rows[0];
  return r ? String(r.accion).slice(accion.length + 1) : null;
}

/** Grupo: valida que el hito pueda marcarse 'Completed' en el escrow. */
export async function verificarCompletable(db: Ejecutor, hitoId: string, usuarioId: string): Promise<DatosHitoEscrow> {
  const d = await datosHitoEscrow(db, hitoId);
  if (d.grupoUsuarioId !== usuarioId) throw new ErrorLiberacion("Hito no encontrado.");
  exigirEscrowEnEjecucion(d);
  // También con el hito ya aprobado: RS puede aprobar la evidencia antes de que el grupo firme (#105).
  if (d.hitoEstado !== "evidencia_enviada" && d.hitoEstado !== "aprobado") {
    throw new ErrorLiberacion("El hito debe tener evidencia enviada para marcarlo como completado.");
  }
  return d;
}

/** RS: valida el paso 'aprobar' (aprobar el hito en el escrow). Requiere evidencia aprobada y hito Completed. */
export async function verificarAprobable(db: Ejecutor, hitoId: string): Promise<DatosHitoEscrow> {
  const d = await datosHitoEscrow(db, hitoId);
  exigirEscrowEnEjecucion(d);
  if (d.hitoEstado !== "aprobado") throw new ErrorLiberacion("Primero aprueba la evidencia del hito.");
  if (!(await accionRegistrada(db, hitoId, ACCION_COMPLETAR))) {
    throw new ErrorLiberacion("El grupo aún no marcó el hito como completado en el escrow.");
  }
  return d;
}

/** RS: valida el paso 'liberar'. Requiere hito aprobado, aprobación on-chain y campaña en ejecución. */
export async function verificarLiberable(db: Ejecutor, hitoId: string): Promise<DatosHitoEscrow> {
  const d = await verificarAprobable(db, hitoId);
  if (!(await accionRegistrada(db, hitoId, ACCION_APROBAR))) {
    throw new ErrorLiberacion("Primero firma la aprobación del hito en el escrow.");
  }
  return d;
}

async function conTx<T>(db: Ejecutor, fn: () => Promise<T>): Promise<T> {
  await db.query("BEGIN");
  try {
    const r = await fn();
    await db.query("COMMIT");
    return r;
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  }
}

/** Registra (idempotente) un paso on-chain previo a la liberación en la auditoría. */
export async function registrarPaso(
  db: Ejecutor, hitoId: string, accion: typeof ACCION_COMPLETAR | typeof ACCION_APROBAR, txHash: string, usuarioId: string,
): Promise<boolean> {
  if (!txHash) throw new ErrorLiberacion("Falta el hash de la transacción.");
  return conTx(db, async () => {
    await db.query("SELECT id FROM hito WHERE id = $1 FOR UPDATE", [hitoId]);
    if (await accionRegistrada(db, hitoId, accion)) return false;
    await db.query(
      "INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id) VALUES ($1,$2,'hito',$3)", [usuarioId, `${accion}:${txHash}`, hitoId],
    );
    return true;
  });
}

/**
 * Deja el hash de la liberación ANTES de enviarla, con la campaña bloqueada (el mismo bloqueo que la cancelación), para
 * poder registrarla después si la red la acepta y el guardado falla. true si es nuevo; false si es un reintento.
 */
export async function registrarIntentoLiberacion(db: Ejecutor, hitoId: string, txHash: string, usuarioId: string): Promise<boolean> {
  return conTx(db, async () => {
    const h = (await db.query("SELECT estado, campana_id FROM hito WHERE id = $1 FOR UPDATE", [hitoId])).rows[0];
    if (h?.estado !== "aprobado") throw new ErrorLiberacion("Solo se puede liberar un hito aprobado.");
    const c = (await db.query("SELECT estado FROM campana WHERE id = $1 FOR UPDATE", [h.campana_id])).rows[0];
    if (c?.estado === "cancelada") throw new ErrorLiberacion("La campaña está cancelada; ya no se liberan fondos.");
    if (c?.estado !== "en_ejecucion") throw new ErrorLiberacion("La campaña no está en ejecución; no se pueden liberar fondos.");
    const accion = `intento_liberar:${txHash}`;
    const r = await db.query(
      `INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id)
       SELECT $1, $2, 'hito', $3 WHERE NOT EXISTS (SELECT 1 FROM auditoria WHERE entidad = 'hito' AND entidad_id = $3 AND accion = $2)
       RETURNING id`,
      [usuarioId, accion, hitoId],
    );
    return r.rows.length > 0;
  });
}

export type IntentoLiberacion = { hitoId: string; hash: string; usuarioId: string; vencido: boolean };

/** Liberaciones enviadas de hitos sin registrar y sin cerrar. `vencido`: firmada hace más de 15 minutos. */
export async function intentosLiberacion(db: Ejecutor, campanaId: string): Promise<IntentoLiberacion[]> {
  const r = await db.query(
    `SELECT a.entidad_id, a.usuario_id, a.accion, a.fecha < now() - interval '15 minutes' AS vencido
       FROM auditoria a JOIN hito h ON h.id = a.entidad_id
      WHERE a.entidad = 'hito' AND h.campana_id = $1 AND h.estado <> 'liberado' AND a.accion LIKE 'intento_liberar:%'
        AND NOT EXISTS (SELECT 1 FROM auditoria x WHERE x.entidad = 'hito' AND x.entidad_id = a.entidad_id
                          AND x.accion = 'cierre_intento:' || split_part(a.accion, ':', 2))
      ORDER BY a.fecha`,
    [campanaId],
  );
  return r.rows.map((f) => ({ hitoId: f.entidad_id, hash: String(f.accion).split(":")[1], usuarioId: f.usuario_id, vencido: Boolean(f.vencido) }));
}

const UNIDAD = 1e7; // stroops

/**
 * Congela la atribución del hito (RF-30) al liberarlo: una fila por aporte confirmado con su parte
 * proporcional del monto del hito en USDC. El monto del hito sigue la misma regla que escrow.ts
 * (armarHitosEscrow): cada hito = round(COP / tasa * 1e7) stroops y el ÚLTIMO absorbe la diferencia con el presupuesto.
 * Reparto en SQL (numeric), redondeo a 6 decimales y el resto sobre el aporte más grande, de modo que
 * las filas suman EXACTAMENTE el monto del hito. Idempotente (no hace nada si el hito ya tiene filas).
 * Sin tasa congelada no hay monto en USDC: no se escribe nada (la vista usa su cálculo de respaldo).
 */
async function congelarAtribucion(db: Ejecutor, hitoId: string, campanaId: string, presupuesto: number, tasa: number): Promise<void> {
  if (!Number.isFinite(tasa) || tasa <= 0 || !Number.isFinite(presupuesto) || presupuesto <= 0) return;
  const hitos = (await db.query("SELECT id, monto FROM hito WHERE campana_id = $1 ORDER BY orden", [campanaId])).rows;
  const pos = hitos.findIndex((x) => x.id === hitoId);
  if (pos < 0) return;
  const aU = (cop: number) => Math.round((cop / tasa) * UNIDAD);
  let stroops: number;
  if (pos === hitos.length - 1) {
    stroops = aU(presupuesto) - hitos.slice(0, -1).reduce((acc, x) => acc + aU(Number(x.monto)), 0);
  } else {
    stroops = aU(Number(hitos[pos].monto));
  }
  if (!Number.isSafeInteger(stroops) || stroops <= 0) return;
  await db.query(
    `WITH a AS (
       SELECT id, monto_usdc FROM aporte WHERE campana_id = $1 AND estado = 'confirmado'
     ), t AS (SELECT SUM(monto_usdc) AS tot FROM a),
     r AS (
       SELECT a.id, ROUND(a.monto_usdc / t.tot * $3::numeric, 6) AS s,
              row_number() OVER (ORDER BY a.monto_usdc DESC, a.id) AS rn
         FROM a CROSS JOIN t WHERE t.tot > 0
     ), d AS (SELECT $3::numeric - SUM(s) AS resto FROM r),
     f AS (SELECT r.id, r.s + CASE WHEN r.rn = 1 THEN d.resto ELSE 0 END AS m FROM r CROSS JOIN d)
     INSERT INTO atribucion (aporte_id, hito_id, monto_atribuido)
     SELECT f.id, $2, f.m FROM f
      WHERE f.m > 0 AND NOT EXISTS (SELECT 1 FROM atribucion WHERE hito_id = $2)
     ON CONFLICT DO NOTHING`,
    [campanaId, hitoId, `${Math.floor(stroops / UNIDAD)}.${String(stroops % UNIDAD).padStart(7, "0")}`],
  );
}

export type ResultadoLiberacion = { yaLiberado: boolean; campanaCompletada: boolean };

/**
 * Registra la liberación en una sola transacción: hito 'liberado' + hash + (si era el último) campaña 'completada'.
 * Idempotente: si el hito ya está liberado no cambia nada. En una campaña cancelada se registra igual (la
 * liberación ya ocurrió en la red) sin cambiar el estado de la campaña.
 */
export async function registrarLiberacion(
  db: Ejecutor, hitoId: string, txHash: string, usuarioId: string,
): Promise<ResultadoLiberacion> {
  if (!txHash) throw new ErrorLiberacion("Falta el hash de la transacción.");
  return conTx(db, async () => {
    const h = (await db.query("SELECT estado, campana_id FROM hito WHERE id = $1 FOR UPDATE", [hitoId])).rows[0];
    if (!h) throw new ErrorLiberacion("Hito no encontrado.");
    if (h.estado === "liberado") return { yaLiberado: true, campanaCompletada: false };
    if (h.estado !== "aprobado") throw new ErrorLiberacion("Solo se puede liberar un hito aprobado.");
    const c = (await db.query("SELECT estado, presupuesto, tasa_cop_usdc FROM campana WHERE id = $1 FOR UPDATE", [h.campana_id])).rows[0];
    if (c.estado !== "en_ejecucion" && c.estado !== "cancelada") {
      throw new ErrorLiberacion("La campaña aún no está totalmente fondeada (en ejecución); no se pueden liberar fondos.");
    }
    await db.query("UPDATE hito SET estado = 'liberado', release_tx_hash = $2, liberado_en = now() WHERE id = $1", [hitoId, txHash]);
    await db.query(
      "INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id) VALUES ($1,$2,'hito',$3)", [usuarioId, `${ACCION_LIBERAR}:${txHash}`, hitoId],
    );
    await congelarAtribucion(db, hitoId, h.campana_id, Number(c.presupuesto), c.tasa_cop_usdc == null ? NaN : Number(c.tasa_cop_usdc));
    const pend = (await db.query(
      "SELECT count(*)::int AS n FROM hito WHERE campana_id = $1 AND estado <> 'liberado'", [h.campana_id],
    )).rows[0];
    let campanaCompletada = false;
    if (c.estado === "en_ejecucion" && Number(pend.n) === 0) {
      await db.query("UPDATE campana SET estado = 'completada' WHERE id = $1", [h.campana_id]);
      await db.query(
        `INSERT INTO historial_estado (campana_id, estado_anterior, estado_nuevo, comentario, usuario_id)
         VALUES ($1,'en_ejecucion','completada','Todos los hitos fueron liberados',$2)`, [h.campana_id, usuarioId],
      );
      campanaCompletada = true;
    }
    return { yaLiberado: false, campanaCompletada };
  });
}
