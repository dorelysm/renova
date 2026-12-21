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

/** Próximos pasos de un grupo, del más urgente al menos. Lista vacía = todo al día. */
export async function pasosDeGrupo(ex: Consulta, usuarioId: string): Promise<Paso[]> {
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
    `SELECT c.id, c.titulo, c.estado,
            (SELECT count(*) FROM hito h WHERE h.campana_id = c.id AND h.estado = 'pendiente') AS hitos_pendientes
       FROM campana c WHERE c.grupo_id = $1 ORDER BY c.titulo`, [g.id],
  )).rows;
  if (camps.length === 0) pasos.push({ texto: "Crea tu primera campaña", href: "/grupo/campanas/nueva" });
  for (const c of camps) {
    if (c.estado === "rechazada") pasos.push({ texto: `Corrige y reenvía «${c.titulo}»: RS la devolvió`, href: `/grupo/campanas/${c.id}` });
    else if (c.estado === "borrador") pasos.push({ texto: `Termina y envía a revisión «${c.titulo}»`, href: `/grupo/campanas/${c.id}` });
    else if (c.estado === "en_ejecucion" && Number(c.hitos_pendientes) > 0) {
      pasos.push({ texto: `Sube la evidencia de «${c.titulo}» (${c.hitos_pendientes} ${Number(c.hitos_pendientes) === 1 ? "hito" : "hitos"} por demostrar)`, href: `/grupo/campanas/${c.id}/evidencias` });
    }
  }
  const esp = Number((await ex.query(
    `SELECT count(*) AS n FROM donacion_especie de JOIN campana c ON c.id = de.campana_id
      WHERE c.grupo_id = $1 AND de.estado = 'en_transito' AND de.recepcion_confirmada_en IS NULL`, [g.id],
  )).rows[0].n);
  if (esp > 0) pasos.push({ texto: `Confirma la recepción de ${esp} ${esp === 1 ? "donación en especie" : "donaciones en especie"}`, href: "/grupo/especie" });
  return pasos;
}
