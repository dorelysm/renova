// Ancla on-chain de las donaciones en especie (issue #48; SRS RF-55). Autocontenido para poder importarlo desde node.
// Escribe en Stellar SOLO una etiqueta y un hash SHA-256 mediante una operación manageData firmada por RS.
// No transfiere valor, no libera fondos y no lleva datos personales ni texto libre (RNF-01). La plataforma nunca guarda
// claves privadas (RNF-04): arma XDR sin firmar y valida el XDR firmado antes de enviarlo.
import { Account, BASE_FEE, Horizon, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

const HORIZON_URL = "https://horizon-testnet.stellar.org";
const PASSPHRASE = Networks.TESTNET;
const TIMEOUT_SEGUNDOS = 180;

/** Error con un mensaje escrito para mostrarse al usuario. */
export class ErrorAncla extends Error {}

export type PasoAncla = "validacion" | "entrega";
export const CODIGO_PASO: Record<PasoAncla, "val" | "ent"> = { validacion: "val", entrega: "ent" };
/** renova:esp:<id corto>:<paso>:<AAAAMMDDThhmmZ>:<código DANE del municipio> */
export const RE_ETIQUETA = /^renova:esp:([0-9a-f]{8}):(val|ent):(\d{8}T\d{6}Z):(\d{5})$/;
export const CODIGO_MUNICIPIO_DESCONOCIDO = "00000";

const dos = (n: number) => String(n).padStart(2, "0");
export function marcaUtc(d: Date): string {
  return `${d.getUTCFullYear()}${dos(d.getUTCMonth() + 1)}${dos(d.getUTCDate())}T${dos(d.getUTCHours())}${dos(d.getUTCMinutes())}${dos(d.getUTCSeconds())}Z`;
}

export function etiquetaAncla(o: { donacionId: string; paso: PasoAncla; municipioCodigo?: string | null; fecha?: Date }): string {
  const id = o.donacionId.replace(/-/g, "").slice(0, 8).toLowerCase();
  const nombre = `renova:esp:${id}:${CODIGO_PASO[o.paso]}:${marcaUtc(o.fecha ?? new Date())}:${o.municipioCodigo ?? CODIGO_MUNICIPIO_DESCONOCIDO}`;
  if (!RE_ETIQUETA.test(nombre) || Buffer.byteLength(nombre) > 64) throw new ErrorAncla("Etiqueta de ancla inválida.");
  return nombre;
}

/** Fecha UTC que lleva una etiqueta, para exigir que sea reciente al confirmar. */
export function fechaDeEtiqueta(nombre: string): Date | null {
  const m = RE_ETIQUETA.exec(nombre);
  if (!m) return null;
  const t = m[3];
  return new Date(Date.UTC(+t.slice(0, 4), +t.slice(4, 6) - 1, +t.slice(6, 8), +t.slice(9, 11), +t.slice(11, 13), +t.slice(13, 15)));
}

const HEX64 = /^[0-9a-f]{64}$/i;

/** XDR sin firmar con una sola operación manageData. Puro: no consulta la red. */
export function armarXdrAncla(fuente: string, secuencia: string, nombre: string, hashHex: string): string {
  if (!RE_ETIQUETA.test(nombre)) throw new ErrorAncla("Etiqueta de ancla inválida.");
  if (!HEX64.test(hashHex)) throw new ErrorAncla("El hash del registro debe ser SHA-256 en hexadecimal.");
  const b = new TransactionBuilder(new Account(fuente, secuencia), { fee: BASE_FEE, networkPassphrase: PASSPHRASE });
  b.addOperation(Operation.manageData({ name: nombre, value: Buffer.from(hashHex, "hex") }));
  return b.setTimeout(TIMEOUT_SEGUNDOS).build().toXDR();
}

export async function buildAncla(fuente: string, nombre: string, hashHex: string): Promise<string> {
  let seq: string;
  try {
    seq = (await new Horizon.Server(HORIZON_URL).loadAccount(fuente)).sequence;
  } catch {
    throw new ErrorAncla("No se pudo consultar tu cuenta en Stellar testnet. Debe existir y tener saldo en XLM.");
  }
  return armarXdrAncla(fuente, seq, nombre, hashHex);
}

/** Verifica que el XDR firmado sea exactamente un manageData de RS con una etiqueta válida y un hash de 32 bytes. */
export function validarXdrAncla(xdr: unknown, fuente: string): { nombre: string; hashHex: string } {
  if (typeof xdr !== "string" || xdr.length < 20 || xdr.length > 20000) throw new ErrorAncla("XDR inválido.");
  let tx;
  try { tx = TransactionBuilder.fromXDR(xdr, PASSPHRASE); } catch { throw new ErrorAncla("XDR inválido."); }
  if ("innerTransaction" in tx) throw new ErrorAncla("No se aceptan transacciones envolventes.");
  if (tx.source !== fuente) throw new ErrorAncla("La transacción no pertenece a tu wallet.");
  if (tx.signatures.length === 0) throw new ErrorAncla("La transacción no está firmada.");
  const kp = Keypair.fromPublicKey(fuente);
  const hash = tx.hash();
  const firmada = tx.signatures.some((s) => { try { return kp.verify(hash, Buffer.from(s.signature.value)); } catch { return false; } });
  if (!firmada) throw new ErrorAncla("La firma de la transacción no corresponde a tu wallet.");
  const falla = () => new ErrorAncla("La transacción no es un ancla de donación en especie.");
  if (tx.operations.length !== 1) throw falla();
  const op = tx.operations[0];
  if (op.type !== "manageData" || (op.source !== undefined && op.source !== fuente)) throw falla();
  if (!RE_ETIQUETA.test(op.name) || !op.value || op.value.length !== 32) throw falla();
  if (tx.memo && tx.memo.type !== "none") throw falla();
  return { nombre: op.name, hashHex: Buffer.from(op.value).toString("hex") };
}

/** La etiqueta debe ser de hace poco (evita reutilizar una transacción vieja firmada). */
export function etiquetaReciente(nombre: string, ahora: Date = new Date(), minutos = 30): boolean {
  const f = fechaDeEtiqueta(nombre);
  return !!f && Math.abs(ahora.getTime() - f.getTime()) <= minutos * 60_000;
}
