// Texto legible de las acciones de la bitácora (RF-42). La acción se guarda como "clave" o "clave:detalle".

const CAMPANA: Record<string, string> = {
  borrador: "Creó la campaña", subida: "Subió la campaña", en_revision: "Envió la campaña a revisión",
  rechazada: "Devolvió la campaña con observaciones", corregida: "Corrigió la campaña", aprobada: "Aprobó la campaña",
  publicada: "Publicó la campaña", descartada: "Descartó la campaña", cancelada: "Canceló la campaña",
  en_ejecucion: "Pasó la campaña a ejecución", completada: "Completó la campaña",
};
const ESPECIE: Record<string, string> = {
  validada: "Validó una donación en especie", rechazada: "Rechazó una donación en especie", en_transito: "Marcó una donación en especie en tránsito",
  entregada: "Aceptó la entrega de una donación en especie", en_uso: "Marcó una donación en especie en uso", cancelada: "Canceló una donación en especie",
};
const FIJAS: Record<string, string> = {
  aprobar_habilitacion: "Aprobó la habilitación de un grupo",
  emitir_certificado_donacion: "Emitió un certificado de donación",
  acepta_fondo_rs: "El donador aceptó la condición sobre los fondos no liberados",
  intento_traslado: "Firmó un paso del traslado al Fondo de RS",
  intento_liberar: "Firmó la liberación de un hito",
  cierre_intento: "Cerró un envío que la red no aceptó",
  disputar_hito: "Abrió la disputa de un hito en el escrow",
  traslado_fondo: "Trasladó fondos al Fondo de RS",
  crear_curso: "Creó un curso",
  aprobar_hito_escrow: "Aprobó un hito en el escrow",
  completar_hito: "Marcó un hito como completado en el escrow",
  revocar_sello: "Revocó el Sello Renova",
  reemitir_sello: "Reemitió el Sello Renova con el emisor actual",
  marcar_curso: "Marcó un curso como completado",
};

export function etiquetaAccion(accion: string): string {
  const i = accion.indexOf(":");
  const clave = i === -1 ? accion : accion.slice(0, i);
  const detalle = i === -1 ? "" : accion.slice(i + 1);
  if (clave === "campana") return CAMPANA[detalle] ?? accion;
  if (clave === "especie") return ESPECIE[detalle] ?? accion;
  if (clave === "evidencia") return detalle === "aprobada" ? "Aprobó la evidencia de un hito" : detalle === "rechazada" ? "Rechazó la evidencia de un hito" : accion;
  if (clave === "verificar_donador") return detalle === "verificado" ? "Verificó a un donador" : detalle === "rechazado" ? "Rechazó a un donador" : accion;
  return FIJAS[clave] ?? accion;
}

const ENTIDADES: Record<string, string> = {
  campana: "Campaña", hito: "Hito", grupo: "Grupo", curso: "Curso", donador: "Donador", aporte: "Aporte",
  donacion_especie: "Donación en especie", usuario: "Usuario", parametro: "Parámetro",
};
export const etiquetaEntidad = (e: string) => ENTIDADES[e] ?? e;
