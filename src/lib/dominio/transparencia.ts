// Transparencia pública por campaña (RF-37, RF-40): se puede auditar sin iniciar sesión.
// Nunca expone datos personales: ni donadores, ni contacto, ni archivos (archivo_key); solo hashes de transacción.
import type { Consulta } from "./aportes";

// Los módulos de dominio no importan a sus hermanos en runtime (los scripts de prueba corren con Node sin resolver extensiones).
const aUsdc = (cop: number, tasa: number | null) => (tasa != null && Number.isFinite(tasa) && tasa > 0 ? cop / tasa : null);

export const ESTADOS_TRANSPARENCIA = ["publicada", "en_ejecucion", "completada"];

export type HitoPublico = {
  orden: number;
  descripcion: string;
  estado: string;
  /** En la moneda de la campaña (USDC si hay tasa congelada; si no, COP). */
  monto: number;
  releaseTxHash: string | null;
  liberadoEn: Date | null;
  evidencias: { descripcion: string | null; sha256: string | null; fecha: Date }[];
};

export type Transparencia = {
  id: string;
  titulo: string;
  organizacion: string;
  estado: string;
  moneda: "COP" | "USDC";
  /** COP por 1 USDC congelada en la campaña; null si no tiene. */
  tasa: number | null;
  escrowId: string | null;
  escrowTxHash: string | null;
  /** Siempre en USDC. */
  recibido: number;
  /** USDC de los hitos liberados; null si la campaña no tiene tasa congelada. */
  liberado: number | null;
  /** recibido - liberado (no negativo); null si no hay tasa. */
  pendiente: number | null;
  hitos: HitoPublico[];
  aportes: { monto: number; txHash: string; fecha: Date }[];
};

/** null si la campaña no existe o no es pública. */
export async function transparenciaCampana(ex: Consulta, campanaId: string): Promise<Transparencia | null> {
  const c = (await ex.query(
    `SELECT c.id, c.titulo, c.estado, c.escrow_id, c.escrow_tx_hash, c.tasa_cop_usdc AS tasa, g.nombre_organizacion
       FROM campana c JOIN grupo g ON g.id = c.grupo_id
      WHERE c.id = $1 AND c.estado = ANY($2::text[])`,
    [campanaId, ESTADOS_TRANSPARENCIA],
  )).rows[0];
  if (!c) return null;
  const tasa = c.tasa == null ? null : Number(c.tasa);
  const enUsdc = aUsdc(1, tasa) != null;

  const [rh, re, ra] = await Promise.all([
    ex.query("SELECT id, orden, descripcion, monto, estado, release_tx_hash, liberado_en FROM hito WHERE campana_id = $1 ORDER BY orden", [campanaId]),
    ex.query(
      `SELECT e.hito_id, e.descripcion, e.sha256, e.fecha FROM evidencia e JOIN hito h ON h.id = e.hito_id
        WHERE h.campana_id = $1 AND e.estado = 'aprobada' AND e.cumple_privacidad ORDER BY e.fecha`,
      [campanaId],
    ),
    ex.query(
      "SELECT monto_usdc, tx_hash, fecha FROM aporte WHERE campana_id = $1 AND estado = 'confirmado' ORDER BY fecha",
      [campanaId],
    ),
  ]);

  const aportes = ra.rows.map((a) => ({ monto: Number(a.monto_usdc), txHash: a.tx_hash as string, fecha: a.fecha as Date }));
  const recibido = aportes.reduce((s, a) => s + a.monto, 0);
  const hitos: HitoPublico[] = rh.rows.map((h) => ({
    orden: h.orden as number,
    descripcion: h.descripcion as string,
    estado: h.estado as string,
    monto: aUsdc(Number(h.monto), tasa) ?? Number(h.monto),
    releaseTxHash: (h.release_tx_hash as string | null) ?? null,
    liberadoEn: (h.liberado_en as Date | null) ?? null,
    evidencias: re.rows
      .filter((e) => e.hito_id === h.id)
      .map((e) => ({ descripcion: e.descripcion as string | null, sha256: e.sha256 as string | null, fecha: e.fecha as Date })),
  }));
  const liberado = enUsdc ? hitos.filter((h) => h.estado === "liberado").reduce((s, h) => s + h.monto, 0) : null;

  return {
    id: c.id as string,
    titulo: c.titulo as string,
    organizacion: c.nombre_organizacion as string,
    estado: c.estado as string,
    moneda: enUsdc ? "USDC" : "COP",
    tasa: enUsdc ? tasa : null,
    escrowId: (c.escrow_id as string | null) ?? null,
    escrowTxHash: (c.escrow_tx_hash as string | null) ?? null,
    recibido,
    liberado,
    pendiente: liberado == null ? null : Math.max(0, recibido - liberado),
    hitos,
    aportes,
  };
}

// ---- Vista de RS (RF-39) ----
// Se calcula con la misma función que la página pública de cada campaña, para que los totales coincidan siempre.

export type FilaCampana = { id: string; titulo: string; organizacion: string; estado: string; recibido: number; liberado: number | null; pendiente: number | null };
export type FilaDonador = { donador: string; verificacion: string; aportes: number; total: number; campanas: number };
export type SeguimientoRS = {
  campanas: FilaCampana[];
  donadores: FilaDonador[];
  /** Sumas en USDC; liberado/pendiente solo suman campañas con tasa congelada (sinTasa cuenta las que no). */
  totales: { recibido: number; liberado: number; pendiente: number; sinTasa: number };
};

export async function seguimientoDonaciones(ex: Consulta): Promise<SeguimientoRS> {
  const ids = (await ex.query(
    `SELECT c.id FROM campana c WHERE c.estado = ANY($1::text[]) ORDER BY c.titulo`, [ESTADOS_TRANSPARENCIA],
  )).rows.map((r) => r.id as string);
  const ts = (await Promise.all(ids.map((id) => transparenciaCampana(ex, id)))).filter((t): t is Transparencia => t !== null);
  const campanas: FilaCampana[] = ts.map((t) => ({
    id: t.id, titulo: t.titulo, organizacion: t.organizacion, estado: t.estado,
    recibido: t.recibido, liberado: t.liberado, pendiente: t.pendiente,
  }));
  const totales = {
    recibido: campanas.reduce((s, c) => s + c.recibido, 0),
    liberado: campanas.reduce((s, c) => s + (c.liberado ?? 0), 0),
    pendiente: campanas.reduce((s, c) => s + (c.pendiente ?? 0), 0),
    sinTasa: campanas.filter((c) => c.liberado == null).length,
  };
  // Por donador: solo aportes confirmados a campañas públicas (las mismas que suman en los totales).
  const rd = await ex.query(
    `SELECT d.nombre_o_razon_social AS donador, d.estado_verificacion AS verificacion,
            COUNT(*) AS aportes, SUM(a.monto_usdc) AS total, COUNT(DISTINCT a.campana_id) AS campanas
       FROM aporte a JOIN donador d ON d.id = a.donador_id JOIN campana c ON c.id = a.campana_id
      WHERE a.estado = 'confirmado' AND c.estado = ANY($1::text[])
      GROUP BY d.id ORDER BY SUM(a.monto_usdc) DESC`,
    [ESTADOS_TRANSPARENCIA],
  );
  const donadores: FilaDonador[] = rd.rows.map((f) => ({
    donador: f.donador as string, verificacion: f.verificacion as string,
    aportes: Number(f.aportes), total: Number(f.total), campanas: Number(f.campanas),
  }));
  return { campanas, donadores, totales };
}

// ---- Exportación de RS (RF-41) ----
// Una fila por aporte confirmado o por liberación de hito, de las mismas campañas y con las mismas reglas que los totales.
// No incluye donadores: solo campaña, monto, estado y hash de la transacción.

export type MovimientoRS = {
  fecha: Date | null;
  campana: string;
  organizacion: string;
  tipo: "aporte" | "liberacion";
  monto: number;
  moneda: "COP" | "USDC";
  estado: string;
  txHash: string | null;
};

export async function movimientosSeguimiento(ex: Consulta): Promise<MovimientoRS[]> {
  const ids = (await ex.query(
    `SELECT c.id FROM campana c WHERE c.estado = ANY($1::text[]) ORDER BY c.titulo`, [ESTADOS_TRANSPARENCIA],
  )).rows.map((r) => r.id as string);
  const ts = (await Promise.all(ids.map((id) => transparenciaCampana(ex, id)))).filter((t): t is Transparencia => t !== null);
  const filas: MovimientoRS[] = [];
  for (const t of ts) {
    for (const a of t.aportes)
      filas.push({ fecha: a.fecha, campana: t.titulo, organizacion: t.organizacion, tipo: "aporte", monto: a.monto, moneda: "USDC", estado: "confirmado", txHash: a.txHash });
    for (const h of t.hitos.filter((x) => x.estado === "liberado"))
      filas.push({ fecha: h.liberadoEn, campana: t.titulo, organizacion: t.organizacion, tipo: "liberacion", monto: h.monto, moneda: t.moneda, estado: "liberado", txHash: h.releaseTxHash });
  }
  return filas.sort((a, b) => (a.fecha?.getTime() ?? 0) - (b.fecha?.getTime() ?? 0));
}
