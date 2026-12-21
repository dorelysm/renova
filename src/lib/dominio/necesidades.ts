// Necesidades en especie de una campaña (issue #98). Cada necesidad tiene cantidad y valor unitario; las donaciones en
// especie que responden a ella (y que RS ya validó) la van cubriendo. Sin imports en runtime (los scripts de prueba corren con Node).
type Consulta = { query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> };

export type NecesidadInput = { descripcion: string; cantidad: number; valorUnitario: number };

/** Estados que ya cubren la necesidad (RS validó la donación). */
export const ESTADOS_CUBIERTOS = ["validada", "en_transito", "entregada", "en_uso"];
/** Estados que reservan cantidad: lo cubierto más lo que está en revisión de RS (no se puede donar de más). */
export const ESTADOS_RESERVADOS = ["registrada", ...ESTADOS_CUBIERTOS];

export type Necesidad = {
  id: string;
  descripcion: string;
  cantidad: number;
  valorUnitario: number;
  cubierta: number; // validada por RS
  enRevision: number; // registrada, esperando a RS
  disponible: number; // lo que aún se puede donar
  valorTotal: number;
  valorCubierto: number;
};

export async function necesidadesDeCampana(ex: Consulta, campanaId: string): Promise<Necesidad[]> {
  const r = await ex.query(
    `SELECT n.id, n.descripcion, n.cantidad, n.valor_unitario,
            COALESCE(SUM(de.cantidad) FILTER (WHERE de.estado = ANY($2::text[])), 0) AS cubierta,
            COALESCE(SUM(de.cantidad) FILTER (WHERE de.estado = 'registrada'), 0) AS en_revision
       FROM necesidad_especie n LEFT JOIN donacion_especie de ON de.necesidad_id = n.id
      WHERE n.campana_id = $1 GROUP BY n.id ORDER BY n.orden`,
    [campanaId, ESTADOS_CUBIERTOS],
  );
  return r.rows.map((x) => {
    const cantidad = Number(x.cantidad);
    const valorUnitario = Number(x.valor_unitario);
    const cubierta = Math.min(cantidad, Number(x.cubierta));
    const enRevision = Number(x.en_revision);
    return {
      id: String(x.id), descripcion: String(x.descripcion), cantidad, valorUnitario, cubierta, enRevision,
      disponible: Math.max(0, cantidad - cubierta - enRevision),
      valorTotal: cantidad * valorUnitario, valorCubierto: cubierta * valorUnitario,
    };
  });
}

export type ResumenMeta = {
  dineroMeta: number; dineroFondeado: number; dineroFalta: number;
  especieMeta: number; especieCubierta: number; especieFalta: number;
  metaTotal: number; cubierto: number; falta: number; porcentaje: number;
};

/** Meta total = dinero (presupuesto) + valor de las necesidades en especie. Todo en COP. */
export function resumenMeta(presupuesto: number, fondeadoCop: number, necesidades: Pick<Necesidad, "valorTotal" | "valorCubierto">[]): ResumenMeta {
  const dineroMeta = Number(presupuesto) || 0;
  const dineroFondeado = Math.min(dineroMeta, Math.max(0, Number(fondeadoCop) || 0));
  const especieMeta = necesidades.reduce((s, n) => s + n.valorTotal, 0);
  const especieCubierta = Math.min(especieMeta, necesidades.reduce((s, n) => s + n.valorCubierto, 0));
  const metaTotal = dineroMeta + especieMeta;
  const cubierto = dineroFondeado + especieCubierta;
  return {
    dineroMeta, dineroFondeado, dineroFalta: dineroMeta - dineroFondeado,
    especieMeta, especieCubierta, especieFalta: especieMeta - especieCubierta,
    metaTotal, cubierto, falta: metaTotal - cubierto,
    porcentaje: metaTotal > 0 ? Math.min(100, Math.round((cubierto / metaTotal) * 100)) : 0,
  };
}
