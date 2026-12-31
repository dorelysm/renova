// pg deja que los parámetros ssl* de la URL reemplacen el objeto `ssl` (p. ej. sslmode=no-verify
// apagaría la verificación); por eso se quitan siempre de la URL.
const PARAMETROS_SSL = ["sslmode", "ssl", "sslcert", "sslkey", "sslrootcert", "sslnegotiation", "uselibpqcompat"];

/**
 * Opciones de conexión de pg: sin TLS en local o red privada; verificado en cualquier otro host.
 * @param {string} url
 * @param {Record<string, string | undefined>} [env]
 * @returns {{ connectionString: string, ssl: false | { rejectUnauthorized: true, ca?: string } }}
 */
export function conexionDb(url, env = process.env) {
  let destino;
  try {
    destino = new URL(url);
  } catch {
    // El error original lleva la URL completa (con la clave) en `input`.
    throw new Error("DATABASE_URL no es una URL válida.");
  }
  const host = destino.hostname.toLowerCase();
  // pg resuelve el destino a su manera (?host=, PGHOST, %xx, IPv4 numérica): se rechaza lo que
  // podría hacer que conecte a un host distinto del que aquí se clasifica. Sin la URL en el error.
  if (!host) throw new Error("DATABASE_URL sin host.");
  if (destino.searchParams.has("host")) throw new Error("DATABASE_URL no admite el parámetro host.");
  if ((!host.startsWith("[") && !/^[a-z0-9._-]+$/.test(host)) || /^(\d+$|0x)/.test(host)) {
    throw new Error("DATABASE_URL tiene un host no válido.");
  }
  for (const parametro of PARAMETROS_SSL) destino.searchParams.delete(parametro);
  const privado =
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "[::1]" ||
    host.endsWith(".railway.internal") ||
    // Nombre sin punto (p. ej. `db` en docker-compose); las IPv6 van entre corchetes y no cuentan.
    (!host.startsWith("[") && !host.includes("."));
  if (privado) return { connectionString: destino.toString(), ssl: false };

  const ca = env.DATABASE_CA_CERT?.replaceAll("\\n", "\n").trim();
  return { connectionString: destino.toString(), ssl: { rejectUnauthorized: true, ...(ca ? { ca } : {}) } };
}
