// Content-Security-Policy de las páginas. Sin imports para poder probarla con node (scripts/test-cabeceras.mjs).

/**
 * Origen desde el que el navegador carga las URL firmadas del bucket (misma regla que lib/storage.ts:
 * "path" usa el endpoint; si no, el bucket va en el host). null si no está configurado.
 */
export function origenBucket(env: Record<string, string | undefined>): string | null {
  const { BUCKET_ENDPOINT, BUCKET_NAME, BUCKET_URL_STYLE } = env;
  if (!BUCKET_ENDPOINT) return null;
  try {
    const u = new URL(BUCKET_ENDPOINT);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (BUCKET_URL_STYLE === "path") return u.origin;
    return BUCKET_NAME ? new URL(`${u.protocol}//${BUCKET_NAME}.${u.host}`).origin : null;
  } catch {
    return null;
  }
}

/** Sin nonce: el HTML estático de Next trae scripts en línea. Se calcula en ejecución porque depende del bucket. */
export function politicaCsp(env: Record<string, string | undefined>): string {
  const dev = env.NODE_ENV === "development"; // React usa eval solo en desarrollo
  const bucket = origenBucket(env);
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    // Iconos de Stellar Wallets Kit y logos de Pollar.
    "img-src 'self' data: blob: https://stellar.creit.tech https://uni.onekey-asset.com https://scopuly.com https://pollar.xyz https://www.pollar.xyz" +
      (bucket ? ` ${bucket}` : ""),
    "connect-src 'self' https://sdk.api.pollar.xyz https://authproxy.turnkey.com https://horizon-testnet.stellar.org https://horizon.stellar.org",
    "frame-src 'self' https://albedo.link",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
