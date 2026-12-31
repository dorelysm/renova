// Creación del escrow Trustless Work al aprobar una campaña (RF-23..RF-26, issue #12).
// Funciones puras (sin red) que reciben un ejecutor {query} sobre UNA sola conexión.
// La firma ocurre en la wallet de RS; aquí solo se arma el payload y se registra el resultado.
import type { Ejecutor } from "./campanas";

export class ErrorEscrow extends Error {}

// USDC testnet (docs/trustless-work.md): emisor del activo.
export const USDC_TESTNET = {
  address: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
  symbol: "USDC",
};

export const ESTADOS_APROBABLES = ["en_revision", "corregida"];

export type HitoEscrow = { descripcion: string; monto: number };
export type HitoDeploy = { description: string; amount: number; receiver: string };

const UNIDAD = 1e7; // 7 decimales (precisión de Stellar)
const aUnidades = (cop: number, tasa: number) => Math.round((cop / tasa) * UNIDAD);

/**
 * Convierte los hitos (COP) a montos USDC con 7 decimales. La diferencia de redondeo va en el
 * ÚLTIMO hito para que la suma sea exactamente copToUsdc(presupuesto, tasa).
 */
export function armarHitosEscrow(
  hitos: HitoEscrow[],
  presupuestoCop: number,
  tasa: number,
): { descripcion: string; amount: number }[] {
  if (!Number.isFinite(tasa) || tasa <= 0) throw new ErrorEscrow("La tasa COP/USDC debe ser mayor que cero.");
  if (!Number.isFinite(presupuestoCop) || presupuestoCop <= 0) throw new ErrorEscrow("El presupuesto debe ser mayor que cero.");
  if (hitos.length < 1) throw new ErrorEscrow("La campaña no tiene hitos.");
  if (hitos.length > 50) throw new ErrorEscrow("Trustless Work admite como máximo 50 hitos.");
  for (const h of hitos) {
    if (!Number.isFinite(h.monto) || h.monto <= 0) throw new ErrorEscrow("Todos los hitos deben tener un monto mayor que cero.");
  }
  const total = aUnidades(presupuestoCop, tasa);
  const unidades = hitos.map((h) => aUnidades(h.monto, tasa));
  const previas = unidades.slice(0, -1).reduce((a, b) => a + b, 0);
  unidades[unidades.length - 1] = total - previas;
  if (unidades.some((u) => u <= 0)) throw new ErrorEscrow("Los montos de los hitos no son coherentes con el presupuesto y la tasa.");
  return hitos.map((h, i) => ({ descripcion: h.descripcion, amount: unidades[i] / UNIDAD }));
}

export type CampanaEscrow = {
  id: string;
  titulo: string;
  descripcion: string;
  estado: string;
  presupuesto: number;
  escrowId: string | null;
  tasa: number;
  grupoWallet: string;
  hitos: HitoEscrow[];
};

/** Carga y valida lo necesario para crear el escrow. Lanza ErrorEscrow con mensaje en español. */
export async function cargarCampanaEscrow(db: Ejecutor, campanaId: string): Promise<CampanaEscrow> {
  const r = await db.query(
    `SELECT c.id, c.titulo, c.descripcion, c.estado, c.presupuesto, c.escrow_id, c.tasa_cop_usdc,
            g.estado_habilitacion, u.wallet AS grupo_wallet
     FROM campana c JOIN grupo g ON g.id = c.grupo_id JOIN usuario u ON u.id = g.usuario_id
     WHERE c.id = $1`,
    [campanaId],
  );
  const c = r.rows[0];
  if (!c) throw new ErrorEscrow("Campaña no encontrada.");
  if (c.escrow_id) {
    // Idempotencia: ya hay escrow; solo falta (o ya está) la aprobación.
    return construir(c, [], c.tasa_cop_usdc ? Number(c.tasa_cop_usdc) : 0);
  }
  if (!ESTADOS_APROBABLES.includes(c.estado))
    throw new ErrorEscrow(`Solo se puede aprobar una campaña en revisión (estado actual: "${c.estado}").`);
  if (c.estado_habilitacion !== "habilitado") throw new ErrorEscrow("El grupo ya no está habilitado.");
  if (!c.grupo_wallet) throw new ErrorEscrow("El grupo no tiene wallet registrada.");
  let tasa = c.tasa_cop_usdc ? Number(c.tasa_cop_usdc) : NaN;
  if (!Number.isFinite(tasa) || tasa <= 0) {
    const t = await db.query("SELECT valor FROM parametro WHERE clave = 'tasa_cop_usdc'");
    tasa = Number(t.rows[0]?.valor);
  }
  if (!Number.isFinite(tasa) || tasa <= 0) throw new ErrorEscrow("No hay una tasa COP/USD vigente configurada.");
  const h = await db.query("SELECT descripcion, monto FROM hito WHERE campana_id = $1 ORDER BY orden", [campanaId]);
  return construir(c, h.rows.map((x) => ({ descripcion: x.descripcion, monto: Number(x.monto) })), tasa);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function construir(c: any, hitos: HitoEscrow[], tasa: number): CampanaEscrow {
  return {
    id: c.id, titulo: c.titulo, descripcion: c.descripcion ?? "", estado: c.estado,
    presupuesto: Number(c.presupuesto), escrowId: c.escrow_id ?? null, tasa,
    grupoWallet: c.grupo_wallet ?? "", hitos,
  };
}

/**
 * Payload para POST /deployer/multi-release. RS = signer y todos los roles de control. `disputasWallet` (opcional)
 * queda como platformAddress y así puede abrir disputas sin la firma del grupo.
 */
export function armarDeployEscrow(c: CampanaEscrow, rsWallet: string, disputasWallet?: string | null) {
  const montos = armarHitosEscrow(c.hitos, c.presupuesto, c.tasa);
  // RNF-01 / issue #24: lo que va a la cadena es neutro. El título, la descripción y los hitos son texto libre
  // del grupo (podrían nombrar personas o menores), así que solo viven en la base de datos de la plataforma.
  const milestones: HitoDeploy[] = montos.map((m, i) => ({
    description: `Hito ${i + 1}`,
    amount: m.amount,
    receiver: c.grupoWallet,
  }));
  return {
    signer: rsWallet,
    engagementId: c.id,
    title: `Renova · campaña ${c.id.slice(0, 8)}`,
    description: `Campaña Renova ${c.id}`,
    roles: {
      approver: rsWallet,
      serviceProvider: c.grupoWallet,
      platformAddress: disputasWallet || rsWallet,
      releaseSigner: rsWallet,
      disputeResolver: rsWallet,
    },
    platformFee: 0,
    milestones,
    trustline: { ...USDC_TESTNET },
  };
}

/**
 * Registra el escrow y aprueba la campaña en UNA transacción (solo tras crear el escrow).
 * Idempotente: si escrow_id ya está puesto, solo aprueba (si aún no lo está).
 */
export async function registrarEscrow(
  db: Ejecutor,
  p: { campanaId: string; contractId: string; txHash: string | null; tasa: number; rsUsuarioId: string },
): Promise<{ yaAprobada: boolean }> {
  await db.query("BEGIN");
  try {
    const r = await db.query("SELECT estado, escrow_id FROM campana WHERE id = $1 FOR UPDATE", [p.campanaId]);
    const c = r.rows[0];
    if (!c) throw new ErrorEscrow("Campaña no encontrada.");
    if (c.estado === "aprobada" && c.escrow_id) {
      await db.query("COMMIT");
      return { yaAprobada: true };
    }
    if (!ESTADOS_APROBABLES.includes(c.estado))
      throw new ErrorEscrow(`Transición no permitida: ${c.estado} → aprobada.`);
    if (c.escrow_id && c.escrow_id !== p.contractId)
      throw new ErrorEscrow("La campaña ya tiene otro escrow asociado.");
    if (!p.contractId) throw new ErrorEscrow("Falta el identificador del contrato de escrow.");
    const u = await db.query(
      `UPDATE campana SET escrow_id = $2, escrow_tx_hash = COALESCE($3, escrow_tx_hash), tasa_cop_usdc = CASE WHEN $4::numeric > 0 THEN $4::numeric ELSE tasa_cop_usdc END, estado = 'aprobada'
       WHERE id = $1 AND estado = $5 RETURNING id`,
      [p.campanaId, p.contractId, p.txHash, p.tasa, c.estado],
    );
    if (!u.rows[0]) throw new ErrorEscrow("La campaña cambió de estado; recarga e intenta de nuevo.");
    await db.query(
      "INSERT INTO historial_estado (campana_id, estado_anterior, estado_nuevo, comentario, usuario_id) VALUES ($1,$2,'aprobada',NULL,$3)",
      [p.campanaId, c.estado, p.rsUsuarioId],
    );
    await db.query("COMMIT");
    return { yaAprobada: false };
  } catch (e) {
    try { await db.query("ROLLBACK"); } catch { /* conservar error original */ }
    throw e;
  }
}
