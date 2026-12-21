// Avance de los hitos de una campaña en ejecución (#104, #106, #107): una sola lectura que usan el grupo y RS.
// Sin imports para poder probarlo con PGlite desde node (scripts/test-ejecucion.mjs).
type Consulta = { query(sql: string, params?: unknown[]): Promise<{ rows: any[] }> }; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Etapas de un hito, en orden. La etapa actual es la que espera una acción (ver `etapaDeHito`). */
export const ETAPAS_HITO = ["Evidencia", "Completado en el escrow", "Revisión de RS", "Liberación"] as const;

export type HitoAvance = {
  id: string;
  orden: number;
  descripcion: string;
  monto: number;
  estado: "pendiente" | "evidencia_enviada" | "aprobado" | "liberado";
  /** El grupo firmó «completado» en el escrow. */
  completado: boolean;
  /** Evidencias enviadas (no rechazadas) del hito. */
  evidencias: number;
  /** Motivo con que RS rechazó la última evidencia, mientras el hito siga pendiente. */
  ultimoRechazo: string | null;
  releaseTx: string | null;
  liberadoEn: Date | null;
  etapa: number;
  /** A quién le toca el siguiente paso. */
  turno: "grupo" | "rs" | null;
};

/**
 * Etapa (1 a 4) en que espera el hito; 5 = todo hecho (liberado).
 * Con evidencia enviada o aprobada y sin firma del grupo, la acción pendiente es la del grupo (etapa 2): RS puede
 * aprobar la evidencia antes, pero no liberar hasta que el grupo firme (#105).
 */
export function etapaDeHito(estado: string, completado: boolean): { etapa: number; turno: "grupo" | "rs" | null } {
  if (estado === "liberado") return { etapa: 5, turno: null };
  if (estado === "pendiente") return { etapa: 1, turno: "grupo" };
  if (!completado) return { etapa: 2, turno: "grupo" };
  return estado === "evidencia_enviada" ? { etapa: 3, turno: "rs" } : { etapa: 4, turno: "rs" };
}

/** Hitos de la campaña con su avance. */
export async function avanceDeCampana(ex: Consulta, campanaId: string): Promise<HitoAvance[]> {
  const { rows } = await ex.query(
    `SELECT h.id, h.orden, h.descripcion, h.monto, h.estado, h.release_tx_hash, h.liberado_en,
            EXISTS (SELECT 1 FROM auditoria a WHERE a.entidad = 'hito' AND a.entidad_id = h.id AND a.accion LIKE 'completar_hito:%') AS completado,
            (SELECT count(*)::int FROM evidencia e WHERE e.hito_id = h.id AND e.estado <> 'rechazada') AS evidencias,
            (SELECT e.motivo_rechazo FROM evidencia e WHERE e.hito_id = h.id AND e.estado = 'rechazada' ORDER BY e.fecha DESC LIMIT 1) AS rechazo
       FROM hito h WHERE h.campana_id = $1 ORDER BY h.orden`, [campanaId],
  );
  return rows.map((r) => {
    const completado = Boolean(r.completado);
    return {
      id: String(r.id), orden: Number(r.orden), descripcion: String(r.descripcion), monto: Number(r.monto),
      estado: r.estado, completado, evidencias: Number(r.evidencias),
      ultimoRechazo: r.estado === "pendiente" ? (r.rechazo ?? null) : null,
      releaseTx: r.release_tx_hash ?? null, liberadoEn: r.liberado_en ?? null,
      ...etapaDeHito(r.estado, completado),
    };
  });
}

export type ResumenAvance = { total: number; liberados: number; montoTotal: number; montoLiberado: number; montoPorLiberar: number };

export function resumenAvance(hitos: Pick<HitoAvance, "estado" | "monto">[]): ResumenAvance {
  const montoTotal = hitos.reduce((a, h) => a + h.monto, 0);
  const montoLiberado = hitos.filter((h) => h.estado === "liberado").reduce((a, h) => a + h.monto, 0);
  return {
    total: hitos.length, liberados: hitos.filter((h) => h.estado === "liberado").length,
    montoTotal, montoLiberado, montoPorLiberar: montoTotal - montoLiberado,
  };
}

/** Frase corta con lo que sigue en el hito, para el grupo. */
export function textoParaGrupo(h: Pick<HitoAvance, "estado" | "etapa" | "ultimoRechazo">): string {
  if (h.estado === "liberado") return "Hito liberado: los fondos ya están en tu wallet.";
  if (h.estado === "pendiente") return h.ultimoRechazo ? "RS rechazó la evidencia: lee el motivo y sube otra." : "Sube la evidencia de este hito.";
  if (h.etapa === 2) return "Firma en tu wallet que el hito está completado.";
  if (h.etapa === 3) return "RS está revisando tu evidencia.";
  return "Evidencia aprobada: RS liberará los fondos.";
}

/** Frase corta con lo que sigue en el hito, para RS. */
export function textoParaRs(h: Pick<HitoAvance, "estado" | "etapa">): string {
  if (h.estado === "liberado") return "Liberado.";
  if (h.estado === "pendiente") return "Esperando la evidencia del grupo.";
  if (h.etapa === 2) return h.estado === "aprobado" ? "Evidencia aprobada; falta que el grupo marque el hito como completado." : "El grupo aún no marcó el hito como completado.";
  if (h.etapa === 3) return "Evidencia por revisar.";
  return "Listo para liberar los fondos.";
}
