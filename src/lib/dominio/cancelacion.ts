// Cancelación de campañas y traslado de lo no liberado al Fondo de RS (RF-49, RF-50).
// Funciones de dominio con ejecutor inyectado; sin imports de hermanos en runtime (se prueban con node).
import { StrKey } from "@stellar/stellar-sdk";
import type { Ejecutor } from "./campanas";

/** Error de regla de negocio (mensaje apto para el usuario). */
export class ErrorCancelacion extends Error {}

export const ETIQUETA_CANCELACION = {
  plazo_vencido: "El plazo de financiación venció sin alcanzar la meta",
  detenida: "La campaña fue detenida",
  evidencia_rechazada: "La evidencia de un hito fue rechazada definitivamente",
} as const;
export type CategoriaCancelacion = keyof typeof ETIQUETA_CANCELACION;
export const esCategoria = (v: unknown): v is CategoriaCancelacion =>
  typeof v === "string" && Object.prototype.hasOwnProperty.call(ETIQUETA_CANCELACION, v);
export const etiquetaCancelacion = (c: string) => (esCategoria(c) ? ETIQUETA_CANCELACION[c] : "Campaña cancelada");

/** Categorías que se pueden elegir según el estado y el plazo. */
export function categoriasDisponibles(estado: string, plazo: Date | string | null, ahora: Date = new Date()): CategoriaCancelacion[] {
  if (estado === "publicada") {
    const vencido = !!plazo && new Date(plazo).getTime() <= ahora.getTime();
    return vencido ? ["plazo_vencido", "detenida"] : ["detenida"];
  }
  return estado === "en_ejecucion" ? ["detenida", "evidencia_rechazada"] : [];
}

async function conTx<T>(db: Ejecutor, fn: () => Promise<T>): Promise<T> {
  await db.query("BEGIN");
  try {
    const r = await fn();
    await db.query("COMMIT");
    return r;
  } catch (e) {
    try { await db.query("ROLLBACK"); } catch { /* conservar el error original */ }
    throw e;
  }
}

const auditar = (db: Ejecutor, usuarioId: string, accion: string, campanaId: string) =>
  db.query("INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id) VALUES ($1,$2,'campana',$3)", [usuarioId, accion, campanaId]);

/**
 * RS cancela una campaña publicada o en ejecución. Bloquea la fila de la campaña (el mismo bloqueo que la
 * confirmación de aportes y la liberación). La nota es privada: al historial solo va la categoría.
 */
export async function cancelarCampana(
  db: Ejecutor, campanaId: string, rsUsuarioId: string, categoria: unknown, nota?: unknown, ahora: Date = new Date(),
): Promise<void> {
  if (!esCategoria(categoria)) throw new ErrorCancelacion("Elige el motivo de la cancelación.");
  const privada = typeof nota === "string" ? nota.trim() : "";
  if (privada.length > 2000) throw new ErrorCancelacion("La nota no puede superar 2000 caracteres.");
  await conTx(db, async () => {
    const c = (await db.query("SELECT estado, plazo_financiacion FROM campana WHERE id = $1 FOR UPDATE", [campanaId])).rows[0];
    if (!c) throw new ErrorCancelacion("Campaña no encontrada.");
    if (c.estado !== "publicada" && c.estado !== "en_ejecucion") {
      throw new ErrorCancelacion("Solo se puede cancelar una campaña publicada o en ejecución.");
    }
    // 'publicada' implica meta sin alcanzar: al alcanzarla pasa a 'en_ejecucion' bajo este mismo bloqueo.
    if (!categoriasDisponibles(c.estado, c.plazo_financiacion, ahora).includes(categoria)) {
      throw new ErrorCancelacion(categoria === "plazo_vencido"
        ? "Solo aplica si el plazo venció y la campaña no alcanzó la meta."
        : "Solo aplica a una campaña en ejecución.");
    }
    await db.query("UPDATE campana SET estado = 'cancelada' WHERE id = $1", [campanaId]);
    await db.query("INSERT INTO cancelacion (campana_id, categoria, nota, usuario_id) VALUES ($1,$2,$3,$4)", [campanaId, categoria, privada || null, rsUsuarioId]);
    await db.query(
      "INSERT INTO historial_estado (campana_id, estado_anterior, estado_nuevo, comentario, usuario_id) VALUES ($1,$2,'cancelada',$3,$4)",
      [campanaId, c.estado, ETIQUETA_CANCELACION[categoria], rsUsuarioId],
    );
    await auditar(db, rsUsuarioId, "campana:cancelada", campanaId);
  });
}

/**
 * Wallet opcional de una variable de entorno: null si no está; error explícito si no es una dirección G válida o si es
 * la wallet del grupo de la campaña (ni el Fondo ni las disputas pueden quedar en sus manos).
 */
export function walletOpcional(nombre: string, valor: string | undefined, grupoWallet?: string): string | null {
  const v = valor?.trim();
  if (!v) return null;
  if (!StrKey.isValidEd25519PublicKey(v)) throw new ErrorCancelacion(`La variable ${nombre} no es una dirección Stellar válida (G...).`);
  if (v === grupoWallet) throw new ErrorCancelacion(`La variable ${nombre} no puede ser la wallet del grupo.`);
  return v;
}

// ---- Traslado paso a paso (según el escrow en la red) ----

export type PasoTraslado = "disputar" | "resolver" | "retirar";
export type HitoCadena = { montoStroops: bigint; liberado: boolean; resuelto: boolean; disputado: boolean };
export type SiguientePaso =
  | { tipo: "disputar" | "resolver"; indice: number; montoStroops: bigint }
  | { tipo: "retirar"; indice: null; montoStroops: bigint }
  | { tipo: "terminado" };

/**
 * Siguiente paso para vaciar el escrow. Sin saldo se termina aunque queden hitos abiertos (un hito disputado sin
 * saldo no se puede resolver). Primero se resuelve lo que ya está en disputa.
 */
export function siguientePaso(hitos: HitoCadena[], saldoStroops: bigint): SiguientePaso {
  if (saldoStroops <= BigInt(0)) return { tipo: "terminado" };
  const abiertos = hitos.map((h, indice) => ({ ...h, indice })).filter((h) => !h.liberado && !h.resuelto);
  if (!abiertos.length) return { tipo: "retirar", indice: null, montoStroops: saldoStroops };
  const h = abiertos.find((x) => x.disputado) ?? abiertos[0];
  return {
    tipo: h.disputado ? "resolver" : "disputar",
    indice: h.indice,
    montoStroops: h.montoStroops < saldoStroops ? h.montoStroops : saldoStroops,
  };
}

export type RolesEscrow = { platformAddress: string; serviceProvider: string; disputeResolver: string };

/** Quién abre la disputa: la plataforma si es una wallet distinta del resolutor; si no, el grupo. */
export function disputante(r: RolesEscrow): { wallet: string; esGrupo: boolean } {
  return r.platformAddress !== r.disputeResolver
    ? { wallet: r.platformAddress, esGrupo: false }
    : { wallet: r.serviceProvider, esGrupo: true };
}

/**
 * Comprueba que el usuario puede preparar/registrar el paso y devuelve la wallet que debe firmarlo (la del rol en la
 * red). La disputa con una wallet de plataforma aparte la gestiona RS y la firma esa wallet.
 */
export function firmanteDelPaso(
  paso: PasoTraslado, u: { id: string; rol: string; wallet: string }, roles: RolesEscrow, grupoUsuarioId: string,
): string {
  const esRs = u.rol === "rs" || u.rol === "admin";
  if (paso === "disputar") {
    const d = disputante(roles);
    if (!d.esGrupo) {
      if (!esRs) throw new ErrorCancelacion("La disputa de esta campaña la abre RS.");
      return d.wallet;
    }
    if (u.id !== grupoUsuarioId || u.wallet !== d.wallet) {
      throw new ErrorCancelacion("La disputa de este hito la firma el grupo con la wallet que recibe los fondos.");
    }
    return d.wallet;
  }
  if (!esRs || u.wallet !== roles.disputeResolver) {
    throw new ErrorCancelacion("Este paso lo firma RS con la wallet resolutora del escrow.");
  }
  return roles.disputeResolver;
}

// ---- Registro ----

export type Intento = { paso: PasoTraslado; indice: number | null; destino: string | null; hash: string; usuarioId: string };

/**
 * Deja constancia del hash ANTES de enviar: si luego falla el guardado, se recupera consultando la red.
 * true si es nuevo; false si ese hash ya se había intentado (reintento).
 */
export async function registrarIntento(db: Ejecutor, campanaId: string, i: Intento): Promise<boolean> {
  const accion = `intento_traslado:${i.paso}:${i.indice ?? "-"}:${i.destino ?? "-"}:${i.hash}`;
  const r = await db.query(
    `INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id)
     SELECT $1, $2, 'campana', $3 WHERE NOT EXISTS (SELECT 1 FROM auditoria WHERE entidad = 'campana' AND entidad_id = $3 AND accion = $2)
     RETURNING id`,
    [i.usuarioId, accion, campanaId],
  );
  return r.rows.length > 0;
}

/** Cierra un intento que la red rechazó o que venció sin aparecer: deja de estar pendiente. */
export async function cerrarIntento(db: Ejecutor, entidad: "campana" | "hito", entidadId: string, hash: string, usuarioId: string): Promise<void> {
  await db.query(
    `INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id)
     SELECT $1, $2, $3, $4 WHERE NOT EXISTS (SELECT 1 FROM auditoria WHERE entidad = $3 AND entidad_id = $4 AND accion = $2)`,
    [usuarioId, `cierre_intento:${hash}`, entidad, entidadId],
  );
}

export async function yaRegistrado(db: Ejecutor, campanaId: string, hash: string): Promise<boolean> {
  const r = await db.query(
    `SELECT 1 FROM transferencia_fondo WHERE campana_id = $1 AND tx_hash = $2
     UNION ALL SELECT 1 FROM auditoria WHERE entidad = 'campana' AND entidad_id = $1 AND accion LIKE 'disputar_hito:%:' || $2`,
    [campanaId, hash],
  );
  return r.rows.length > 0;
}

/** Intentos firmados sin registro confirmado y sin cerrar. `vencido`: firmado hace más de 15 minutos. */
export async function intentosPendientes(db: Ejecutor, campanaId: string): Promise<(Intento & { vencido: boolean })[]> {
  const r = await db.query(
    `SELECT a.usuario_id, a.accion, a.fecha < now() - interval '15 minutes' AS vencido FROM auditoria a
      WHERE a.entidad = 'campana' AND a.entidad_id = $1 AND a.accion LIKE 'intento_traslado:%'
        AND NOT EXISTS (SELECT 1 FROM auditoria x WHERE x.entidad = 'campana' AND x.entidad_id = $1
                          AND x.accion = 'cierre_intento:' || split_part(a.accion, ':', 5))
      ORDER BY a.fecha`,
    [campanaId],
  );
  const out: (Intento & { vencido: boolean })[] = [];
  for (const f of r.rows) {
    const [, paso, indice, destino, hash] = String(f.accion).split(":");
    if (await yaRegistrado(db, campanaId, hash)) continue;
    out.push({ paso: paso as PasoTraslado, indice: indice === "-" ? null : Number(indice), destino: destino === "-" ? null : destino, hash, usuarioId: f.usuario_id, vencido: Boolean(f.vencido) });
  }
  return out;
}

/** Disputa confirmada en la red (idempotente). No mueve fondos. */
export async function registrarDisputa(db: Ejecutor, campanaId: string, indice: number, txHash: string, usuarioId: string): Promise<void> {
  await conTx(db, async () => {
    await db.query("SELECT id FROM campana WHERE id = $1 FOR UPDATE", [campanaId]);
    if (await yaRegistrado(db, campanaId, txHash)) return;
    await auditar(db, usuarioId, `disputar_hito:${indice}:${txHash}`, campanaId);
  });
}

/** Traslado confirmado en la red (idempotente por hash). `monto` = USDC que salió del escrow. */
export async function registrarTraslado(
  db: Ejecutor, t: { campanaId: string; hitoIndex: number | null; monto: string; destino: string; txHash: string; usuarioId: string },
): Promise<boolean> {
  if (!t.txHash) throw new ErrorCancelacion("Falta el hash de la transacción.");
  return conTx(db, async () => {
    const c = (await db.query("SELECT estado FROM campana WHERE id = $1 FOR UPDATE", [t.campanaId])).rows[0];
    if (c?.estado !== "cancelada") throw new ErrorCancelacion("La campaña no está cancelada.");
    const r = await db.query(
      `INSERT INTO transferencia_fondo (campana_id, hito_index, monto, destino, tx_hash, usuario_id)
       VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (tx_hash) DO NOTHING RETURNING id`,
      [t.campanaId, t.hitoIndex, t.monto, t.destino, t.txHash, t.usuarioId],
    );
    if (!r.rows[0]) return false;
    await auditar(db, t.usuarioId, `traslado_fondo:${t.txHash}`, t.campanaId);
    return true;
  });
}

/**
 * Pasos que la plataforma ya confirmó (el indexador puede ir atrasado): índices de hitos liberados, disputados
 * y resueltos.
 */
export async function pasosConfirmados(db: Ejecutor, campanaId: string): Promise<{ liberados: Set<number>; disputados: Set<number>; resueltos: Set<number> }> {
  const h = await db.query("SELECT estado FROM hito WHERE campana_id = $1 ORDER BY orden", [campanaId]);
  const d = await db.query("SELECT accion FROM auditoria WHERE entidad = 'campana' AND entidad_id = $1 AND accion LIKE 'disputar_hito:%'", [campanaId]);
  const r = await db.query("SELECT hito_index FROM transferencia_fondo WHERE campana_id = $1 AND hito_index IS NOT NULL", [campanaId]);
  return {
    liberados: new Set(h.rows.flatMap((x, i) => (x.estado === "liberado" ? [i] : []))),
    disputados: new Set(d.rows.map((x) => Number(String(x.accion).split(":")[1]))),
    resueltos: new Set(r.rows.map((x) => Number(x.hito_index))),
  };
}
