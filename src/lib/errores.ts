/**
 * Mensaje para el cliente: el del error solo si es de una clase de errores escritos para el usuario;
 * cualquier otro se registra en el servidor y se responde con `generico`.
 */
export function mensajeSeguro(
  contexto: string,
  e: unknown,
  generico: string,
  ...clases: (abstract new (...args: never[]) => Error)[]
): string {
  if (e instanceof Error && clases.some((c) => e instanceof c)) return e.message;
  console.error(`[${contexto}]`, e);
  return generico;
}
