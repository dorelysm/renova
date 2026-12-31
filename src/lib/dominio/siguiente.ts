// "Qué sigue" en los paneles (#84, Fase 3): el próximo paso concreto de cada rol, con enlace a donde se resuelve.
// Sin imports para poder probarlo con PGlite desde node (scripts/test-siguiente.mjs).
type Consulta = { query(sql: string, params?: unknown[]): Promise<{ rows: any[] }> }; // eslint-disable-line @typescript-eslint/no-explicit-any

export type Paso = { texto: string; href: string };

/** Pendientes de RS con cantidad > 0, tal como los devuelve bandejaPendientes. */
export function pasosDeBandeja(pend: { titulo: string; cantidad: number; href: string }[]): Paso[] {
  return pend.filter((p) => p.cantidad > 0).map((p) => ({ texto: `${p.cantidad} · ${p.titulo}`, href: p.href }));
}

/** Próximos pasos de un donador a partir de lo que su panel ya consultó. Los aportes pendientes no tienen paso: solo hay que esperar. */
export function pasosDeDonador(confirmados: number, enProceso: { estado: string; campana: string; campanaId: string }[]): Paso[] {
  const pasos: Paso[] = enProceso
    .filter((a) => a.estado === "fallido")
    .map((a) => ({ texto: `Tu aporte a «${a.campana}» falló: vuelve a intentarlo`, href: `/donador/donar/${a.campanaId}` }));
  if (confirmados === 0 && !enProceso.some((a) => a.estado === "pendiente")) {
    pasos.push({ texto: "Elige una campaña y haz tu primer aporte", href: "/campanas" });
  }
  return pasos;
}

/**
 * Próximos pasos de un grupo, del más urgente al menos. Lista vacía = todo al día.
 * `faltaDisputa` (consulta la red) dice si una campaña cancelada espera que el grupo firme la disputa.
 */
export async function pasosDeGrupo(ex: Consulta, usuarioId: string, faltaDisputa?: (campanaId: string) => Promise<boolean>): Promise<Paso[]> {
  const g = (await ex.query("SELECT id, estado_habilitacion FROM grupo WHERE usuario_id = $1", [usuarioId])).rows[0];
  if (!g) return [];
  const pasos: Paso[] = [];

  if (g.estado_habilitacion === "en_formacion") {
    const c = (await ex.query(
      `SELECT count(*) FILTER (WHERE COALESCE(p.completado, false)) AS hechos, count(*) AS total
         FROM curso cu LEFT JOIN progreso_curso p ON p.curso_id = cu.id AND p.grupo_id = $1 WHERE cu.activo`, [g.id],
    )).rows[0];
    const resto = Number(c.total) - Number(c.hechos);
    pasos.push({ texto: resto > 0 ? `Completa tus cursos de fortalecimiento (te faltan ${resto})` : "Completa tus cursos de fortalecimiento", href: "/grupo/progreso" });
    return pasos;
  }
  if (g.estado_habilitacion === "listo") {
    return [{ texto: "Terminaste los cursos: RS revisará tu habilitación. Mira tu progreso", href: "/grupo/progreso" }];
  }
  if (g.estado_habilitacion === "revocado") {
    return [{ texto: "Tu habilitación está revocada. Consulta el estado de tu sello", href: "/grupo/sello" }];
  }

  // Habilitado
  const sello = (await ex.query("SELECT estado FROM sello WHERE grupo_id = $1", [g.id])).rows[0];
  if (!sello) pasos.push({ texto: "Activa tu Sello Renova", href: "/grupo/sello" });

  const camps = (await ex.query(
    `SELECT c.id, c.titulo, c.estado, c.escrow_id
       FROM campana c WHERE c.grupo_id = $1 ORDER BY c.titulo`, [g.id],
  )).rows;
  // Hitos de las campañas en ejecución que esperan algo (#106). `rechazo` y `completado` salen de evidencia y auditoría.
  const hitosEj = (await ex.query(
    `SELECT h.campana_id, h.orden, h.estado,
            EXISTS (SELECT 1 FROM auditoria a WHERE a.entidad = 'hito' AND a.entidad_id = h.id AND a.accion LIKE 'completar_hito:%') AS completado,
            EXISTS (SELECT 1 FROM evidencia e WHERE e.hito_id = h.id AND e.estado = 'rechazada') AS rechazado
       FROM hito h JOIN campana c ON c.id = h.campana_id
      WHERE c.grupo_id = $1 AND c.estado = 'en_ejecucion' AND h.estado <> 'liberado' ORDER BY h.campana_id, h.orden`, [g.id],
  )).rows;
  if (camps.length === 0) pasos.push({ texto: "Crea tu primera campaña", href: "/grupo/campanas/nueva" });
  for (const c of camps) {
    if (c.estado === "rechazada") pasos.push({ texto: `Corrige y reenvía «${c.titulo}»: RS la devolvió`, href: `/grupo/campanas/${c.id}` });
    else if (c.estado === "borrador") pasos.push({ texto: `Termina y envía a revisión «${c.titulo}»`, href: `/grupo/campanas/${c.id}` });
    else if (c.estado === "cancelada" && faltaDisputa && c.escrow_id && !String(c.escrow_id).startsWith("SIMULADO-") && (await faltaDisputa(c.id))) {
      pasos.push({ texto: `Firmar disputa de «${c.titulo}»: la campaña fue cancelada`, href: `/grupo/campanas/${c.id}` });
    } else if (c.estado === "en_ejecucion") {
      const href = `/grupo/campanas/${c.id}/evidencias`;
      const mios = hitosEj.filter((h) => h.campana_id === c.id);
      for (const h of mios.filter((x) => x.estado !== "pendiente" && !x.completado)) {
        pasos.push({ texto: `Marca el hito ${h.orden} de «${c.titulo}» como completado en el escrow (firma en tu wallet)`, href });
      }
      for (const h of mios.filter((x) => x.estado === "pendiente" && x.rechazado)) {
        pasos.push({ texto: `RS rechazó la evidencia del hito ${h.orden} de «${c.titulo}»: lee el motivo y sube otra`, href });
      }
      const sinEvidencia = mios.filter((x) => x.estado === "pendiente" && !x.rechazado).length;
      if (sinEvidencia > 0) {
        pasos.push({ texto: `Sube la evidencia de «${c.titulo}» (${sinEvidencia} ${sinEvidencia === 1 ? "hito" : "hitos"} por demostrar)`, href });
      }
      const enRevision = mios.filter((x) => x.estado === "evidencia_enviada" && x.completado).length;
      if (enRevision > 0) {
        pasos.push({ texto: `RS está revisando ${enRevision === 1 ? "1 hito" : `${enRevision} hitos`} de «${c.titulo}»: sigue su avance`, href });
      }
    }
  }
  const esp = Number((await ex.query(
    `SELECT count(*) AS n FROM donacion_especie de JOIN campana c ON c.id = de.campana_id
      WHERE c.grupo_id = $1 AND de.estado = 'en_transito' AND de.recepcion_confirmada_en IS NULL`, [g.id],
  )).rows[0].n);
  if (esp > 0) pasos.push({ texto: `Confirma la recepción de ${esp} ${esp === 1 ? "donación en especie" : "donaciones en especie"}`, href: "/grupo/especie" });
  return pasos;
}
