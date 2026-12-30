/** Llave publicable de Pollar, leída en tiempo de ejecución; null si falta o no es de testnet. */
export function clavePollar(): string | null {
  const k = process.env.POLLAR_PUBLISHABLE_KEY?.trim();
  return k?.startsWith("pub_testnet_") ? k : null;
}
