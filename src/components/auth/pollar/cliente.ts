// Solo navegador: un único PollarClient. El SDK solo se descarga si el servidor tiene llave.
import type { PollarClient } from "@pollar/core";
import { olvidarPollar, SIN_CERRAR } from "./direccion";

const LIMITE_MS = 15000;
const NO_DISPONIBLE = "El ingreso con Google o correo no está disponible en este momento.";
const VENCIDA = "Tu sesión de Google o correo venció. Vuelve a ingresar con Google o correo.";
const SIN_CONFIRMAR = "No se pudo confirmar tu sesión de Google o correo. Inténtalo de nuevo en unos segundos.";
const PREPARANDO = "Tu wallet todavía se está preparando. Inténtalo de nuevo en unos segundos.";
const NO_ADMITIDA = "Renova solo admite la wallet que Pollar crea al entrar con Google o correo.";

let cliente: Promise<PollarClient | null> | null = null;

/** Consulta la llave sin descargar el SDK. */
export async function clavePublica(): Promise<string | null> {
  const res = await fetch("/api/config/pollar");
  if (!res.ok) throw new Error(NO_DISPONIBLE);
  return (await res.json()).clave || null;
}

async function crear(): Promise<PollarClient | null> {
  const clave = await clavePublica();
  if (!clave) return null;
  const { PollarClient } = await import("@pollar/core");
  // "prompt": nunca se firma sin que la persona confirme, diga lo que diga el panel de Pollar.
  return new PollarClient({ apiKey: clave, stellarNetwork: "testnet", confirmation: "prompt" });
}

/** null si no hay llave configurada. */
export function clientePollar(): Promise<PollarClient | null> {
  cliente ??= crear().catch((e) => {
    cliente = null;
    throw e;
  });
  return cliente;
}

export async function exigirClientePollar(): Promise<PollarClient> {
  const c = await clientePollar();
  if (!c) throw new Error(NO_DISPONIBLE);
  return c;
}

export function conLimite<T>(promesa: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("Pollar tardó demasiado en responder.")), ms);
    promesa.then(resolve, reject).finally(() => clearTimeout(t));
  });
}

/** Espera a que la sesión guardada se restaure y el servidor de Pollar la confirme. */
export async function direccionVerificada(c: PollarClient): Promise<string> {
  const fin = Date.now() + LIMITE_MS;
  await conLimite(c.ready(), LIMITE_MS);
  let motivo = VENCIDA;
  for (;;) {
    const estado = c.getAuthState();
    if (estado.step === "idle") break;
    const wallet = c.getWallet();
    if (estado.step === "authenticated" && estado.verified && wallet?.address) {
      if (wallet.custody !== "internal") return rechazar(c);
      return wallet.address;
    }
    motivo = estado.step === "authenticated" && estado.verified ? PREPARANDO : SIN_CONFIRMAR;
    if (Date.now() > fin) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(c.getAuthState().step === "idle" ? VENCIDA : motivo);
}

async function rechazar(c: PollarClient): Promise<never> {
  try {
    await conLimite(cerrar(c), LIMITE_MS);
    olvidarPollar();
  } catch {
    throw new Error(`${NO_ADMITIDA} ${SIN_CERRAR}`);
  }
  throw new Error(`${NO_ADMITIDA} Cerramos esa sesión de Pollar.`);
}

// logout() no espera a que se restaure la sesión guardada. Un fallo del servidor de Pollar lo
// absorbe el SDK y borra la sesión local; solo si la sesión sigue ahí se considera un fallo.
async function cerrar(c: PollarClient): Promise<void> {
  await c.ready();
  await c.logout();
  if (c.getAuthState().step !== "idle") throw new Error(SIN_CERRAR);
}

/** Comprueba que la sesión de Pollar sigue viva y es la de `direccion`. */
export async function exigirSesionDe(c: PollarClient, direccion: string): Promise<void> {
  if ((await direccionVerificada(c)) !== direccion) {
    throw new Error("La cuenta de Google o correo abierta no es la de tu sesión en Renova. Vuelve a ingresar con la cuenta correcta.");
  }
}

/** Solo firma: Pollar nunca envía la transacción. */
export async function firmarConPollar(xdr: string, direccion: string): Promise<string> {
  const c = await exigirClientePollar();
  await exigirSesionDe(c, direccion);
  const r = await c.signTx(xdr, { skipSponsorship: true });
  if (r.status === "signed") return r.signedXdr;
  if (r.status === "cosign_pending") throw new Error("Pollar pide la aprobación de un co-firmante: no se firmó.");
  if (r.code === "SDK_CONFIRMATION_DECLINED") throw new Error("Cancelaste la firma.");
  if (r.code === "SDK_CONFIRMATION_UNAVAILABLE") throw new Error("No se pudo mostrar la confirmación de Pollar. Recarga la página e inténtalo de nuevo.");
  throw new Error("Pollar no pudo firmar la transacción. Inténtalo de nuevo.");
}

/** Lanza si la sesión de Pollar no quedó cerrada. */
export async function cerrarSesionPollar(): Promise<void> {
  await cerrar(await exigirClientePollar());
}

/** Al salir de la pantalla: una firma pendiente no debe reaparecer en otra. */
export function rechazarPendientes(c: PollarClient): void {
  // Al suscribirse se reciben las confirmaciones pendientes; se cancela la suscripción enseguida.
  c.onConfirmationRequest((pendientes) => pendientes.forEach((p) => p.reject()))();
}
