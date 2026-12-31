// Estado de un hito al mostrarlo: en una campaña cancelada, lo que no se liberó ya no se hará (no cambia la base).
export const HITO_NO_EJECUTADO = "No se ejecutará";

export const noSeEjecutara = (estadoCampana: string | undefined, estadoHito: string) =>
  estadoCampana === "cancelada" && estadoHito !== "liberado";

export const etiquetaHito = (estadoCampana: string | undefined, estadoHito: string, etiquetas: Record<string, string>) =>
  noSeEjecutara(estadoCampana, estadoHito) ? HITO_NO_EJECUTADO : etiquetas[estadoHito] ?? estadoHito;
