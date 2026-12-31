// Bandeja de pendientes de RS (RF-39): lo que espera una acción suya, con enlace a donde se resuelve.
import type { Consulta } from "./aportes";

export type Pendiente = { clave: string; titulo: string; cantidad: number; href: string };

export async function bandejaPendientes(ex: Consulta): Promise<Pendiente[]> {
  const n = async (sql: string) => Number((await ex.query(sql)).rows[0].n);
  const [cursos, habilitaciones, revision, publicar, evidencias, liberar, donadores, certificados, demoradas] = await Promise.all([
    n("SELECT count(*) AS n FROM grupo WHERE estado_habilitacion = 'en_formacion'"),
    n("SELECT count(*) AS n FROM grupo WHERE estado_habilitacion = 'listo'"),
    n("SELECT count(*) AS n FROM campana WHERE estado IN ('en_revision','corregida')"),
    n("SELECT count(*) AS n FROM campana WHERE estado = 'aprobada'"),
    n("SELECT count(*) AS n FROM hito h JOIN campana c ON c.id = h.campana_id WHERE h.estado = 'evidencia_enviada' AND c.estado <> 'cancelada'"),
    n(`SELECT count(*) AS n FROM hito h JOIN campana c ON c.id = h.campana_id
        WHERE h.estado = 'aprobado' AND c.estado = 'en_ejecucion' AND c.escrow_id IS NOT NULL`),
    n("SELECT count(*) AS n FROM donador WHERE estado_verificacion = 'pendiente'"),
    n(`SELECT count(*) AS n FROM aporte a LEFT JOIN certificado_donacion cd ON cd.aporte_id = a.id
        WHERE a.estado = 'confirmado' AND cd.id IS NULL`),
    // Donaciones en especie validadas o en tránsito sin movimiento por más días que el umbral (RF-57; 15 por defecto).
    n(`SELECT count(*) AS n FROM donacion_especie de
        WHERE de.estado IN ('validada','en_transito')
          AND floor(extract(epoch FROM now() - COALESCE((SELECT max(m.fecha) FROM movimiento_custodia m WHERE m.donacion_id = de.id), de.creada_en)) / 86400)
              > CASE WHEN de.estado = 'en_transito'
                    THEN COALESCE((SELECT NULLIF(valor, '')::int FROM parametro WHERE clave = 'dias_alerta_transito'), 15)
                    ELSE COALESCE((SELECT NULLIF(valor, '')::int FROM parametro WHERE clave = 'dias_alerta_validada'), 15) END`),
  ]);
  return [
    { clave: "cursos", titulo: "Grupos en formación (marcar cursos)", cantidad: cursos, href: "/rs/cursos" },
    { clave: "habilitaciones", titulo: "Grupos listos para habilitar", cantidad: habilitaciones, href: "/rs/habilitacion" },
    { clave: "revision", titulo: "Campañas por revisar", cantidad: revision, href: "/rs/campanas?estado=en_revision" },
    { clave: "publicar", titulo: "Campañas aprobadas por publicar", cantidad: publicar, href: "/rs/campanas?estado=aprobada" },
    { clave: "evidencias", titulo: "Evidencias por revisar", cantidad: evidencias, href: "/rs/evidencias?vista=revisar" },
    { clave: "liberar", titulo: "Hitos aprobados por liberar", cantidad: liberar, href: "/rs/evidencias?vista=liberar" },
    { clave: "donadores", titulo: "Donadores por verificar", cantidad: donadores, href: "/rs/donadores" },
    { clave: "certificados", titulo: "Certificados por emitir", cantidad: certificados, href: "/rs/certificados" },
    { clave: "especie_demorada", titulo: "Donaciones en especie demoradas", cantidad: demoradas, href: "/rs/especie#demoradas" },
  ];
}
