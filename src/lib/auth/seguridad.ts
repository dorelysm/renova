// Defensas de la autenticación (issue #33). Sin alias '@/' para poder probarlas con node.
import { isIP } from "node:net";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Ejecutor = { query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, any>[] }> };

/**
 * Marca el nonce como usado. true si es la primera vez; false si ya se había usado (replay).
 * También limpia los nonces de más de un día (el desafío vence a los 5 minutos).
 */
export async function marcarNonceUsado(ex: Ejecutor, nonce: string): Promise<boolean> {
  if (!nonce || nonce.length > 200) return false;
  await ex.query("DELETE FROM nonce_usado WHERE usado_en < now() - interval '1 day'");
  const r = await ex.query("INSERT INTO nonce_usado (nonce) VALUES ($1) ON CONFLICT (nonce) DO NOTHING RETURNING nonce", [nonce]);
  return r.rows.length === 1;
}

/**
 * Límite de peticiones en ventana fija: cuenta esta petición y devuelve false si ya pasó de `max`
 * dentro de la ventana de `ventanaSeg` segundos para esa clave (p. ej. "verify:1.2.3.4").
 */
export async function permitirPeticion(
  ex: Ejecutor, clave: string, max: number, ventanaSeg: number, ahora: Date = new Date(),
): Promise<boolean> {
  const ventana = Math.floor(ahora.getTime() / 1000 / ventanaSeg);
  const expira = new Date((ventana + 2) * ventanaSeg * 1000);
  await ex.query("DELETE FROM limite_peticion WHERE expira < $1::timestamptz", [ahora.toISOString()]);
  const r = await ex.query(
    `INSERT INTO limite_peticion (clave, ventana, cuenta, expira) VALUES ($1, $2, 1, $3::timestamptz)
     ON CONFLICT (clave, ventana) DO UPDATE SET cuenta = limite_peticion.cuenta + 1 RETURNING cuenta`,
    [clave.slice(0, 200), ventana, expira.toISOString()],
  );
  return Number(r.rows[0].cuenta) <= max;
}

/** Invalida todas las sesiones emitidas hasta ahora para ese usuario (suben token_version). */
export async function revocarSesiones(ex: Ejecutor, usuarioId: string): Promise<void> {
  await ex.query("UPDATE usuario SET token_version = token_version + 1 WHERE id = $1", [usuarioId]);
}

/**
 * IP del cliente: solo X-Real-IP y solo en Railway, que es la cabecera que documenta. Las demás (p. ej. x-forwarded-for)
 * las puede escribir el cliente, y sin proxy todas. Otro proxy necesitaría su propio caso. "desconocida" si no hay.
 */
export function ipDe(
  headers: { get(nombre: string): string | null },
  detrasDeRailway: boolean = !!process.env.RAILWAY_PROJECT_ID,
): string {
  if (!detrasDeRailway) return "desconocida";
  const ip = headers.get("x-real-ip")?.trim();
  return ip && isIP(ip) ? ip : "desconocida";
}

/**
 * POST de la API: si el navegador manda Origin, debe ser el mismo host que sirve la página; y (salvo `json: false`) el cuerpo debe
 * ser JSON (un formulario cruzado no puede enviar application/json sin pasar por CORS).
 */
export function solicitudPostValida(headers: { get(nombre: string): string | null }, o: { json?: boolean } = { json: true }): boolean {
  const tipo = (headers.get("content-type") ?? "").toLowerCase();
  if (o.json !== false && !tipo.startsWith("application/json")) return false;
  const origen = headers.get("origin");
  if (!origen) return true;
  const host = headers.get("x-forwarded-host") ?? headers.get("host");
  try {
    return !!host && new URL(origen).host === host;
  } catch {
    return false;
  }
}
