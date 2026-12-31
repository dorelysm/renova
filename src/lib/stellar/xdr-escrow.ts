// Validador estricto y compartido de los XDR firmados de Trustless Work (escrow Soroban).
// Puro (sin red ni alias "@/"): se prueba con scripts/test-xdr-escrow.mjs.
// fund: forma observada en testnet, fund_escrow(address aportante, datos del escrow (mapa), i128 stroops);
// se exigen el nombre exacto, 3 argumentos y esas posiciones.
// IMPORTANTE: los nombres exactos de función y el orden de argumentos de completar/approve/release NO se
// observaron en la red; por eso se exige que el nombre CONTENGA un token por paso (ajustable abajo)
// y se buscan los valores esperados entre TODOS los argumentos, sin asumir posiciones.
import { Address, Keypair, Networks, TransactionBuilder, scValToNative } from "@stellar/stellar-sdk";

export type PasoEscrow = "deploy" | "fund" | "completar" | "aprobar" | "liberar";

/** Fragmentos (minúsculas) que debe contener el nombre de la función invocada, por paso. Fácil de ajustar. */
export const TOKENS_FUNCION: Record<Exclude<PasoEscrow, "deploy" | "fund">, string[]> = {
  completar: ["milestone", "status"],
  aprobar: ["approve"],
  liberar: ["release"],
};

/** Ventana máxima (segundos) entre ahora y el maxTime de la transacción. */
export const VENTANA_MAX_SEG = 86400;
const ESCALA = BigInt(10000000); // 7 decimales (stroops)

/** Error de validación con mensaje apto para el usuario. */
export class ErrorXdr extends Error {}

export type OpcionesXdr = {
  paso: PasoEscrow;
  /** Wallet de la sesión: debe ser la fuente y firmar. */
  fuente: string;
  /** Contrato del escrow (C...). Obligatorio salvo en 'deploy'. */
  escrowId?: string;
  /** fund: monto esperado en stroops (monto USDC x 10^7). */
  montoStroops?: bigint;
  /** hitos: índice base 0 del hito. */
  indiceHito?: number;
  ahora?: Date;
  /** Solo para registrar una transacción que la red YA muestra exitosa: no se exige vigencia. */
  sinVigencia?: boolean;
};

export type ResultadoXdr = { hash: string; funcName: string; amountStroops?: bigint };

/** Monto USDC (número con hasta 7 decimales) -> stroops, sin aritmética flotante. */
export function montoAStroops(monto: unknown): bigint {
  if (typeof monto !== "number" || !Number.isFinite(monto) || monto <= 0 || Number(monto.toFixed(7)) !== monto) {
    throw new ErrorXdr("El monto debe ser mayor que cero y tener hasta 7 decimales.");
  }
  const [ent, dec = ""] = monto.toFixed(7).split(".");
  return BigInt(ent) * ESCALA + BigInt(dec.padEnd(7, "0"));
}

/** Stroops -> cadena numérica decimal exacta (sin ceros sobrantes). */
export function stroopsAMonto(s: bigint): string {
  const ent = s / ESCALA;
  const dec = (s % ESCALA).toString().padStart(7, "0").replace(/0+$/, "");
  return dec ? `${ent}.${dec}` : `${ent}`;
}

type Hallazgos = { enteros: bigint[]; textos: string[]; direcciones: string[] };

const RE_DIRECCION = /^[GC][A-Z2-7]{55}$/;

// Recorre un valor nativo (scValToNative) buscando enteros, textos y direcciones.
function recorrer(v: unknown, h: Hallazgos, prof = 0): void {
  if (prof > 8 || v === null || v === undefined) return;
  if (typeof v === "bigint") { h.enteros.push(v); return; }
  if (typeof v === "number") { if (Number.isInteger(v)) h.enteros.push(BigInt(v)); return; }
  if (typeof v === "string") {
    if (RE_DIRECCION.test(v)) h.direcciones.push(v); else h.textos.push(v);
    return;
  }
  if (Array.isArray(v)) { for (const x of v) recorrer(x, h, prof + 1); return; }
  if (typeof v === "object" && !(v instanceof Uint8Array)) {
    for (const x of Object.values(v as Record<string, unknown>)) recorrer(x, h, prof + 1);
  }
}

// Forma exacta de fund_escrow(aportante, datos del escrow, monto). Devuelve el monto en stroops.
function validarFondeo(funcName: string, args: Parameters<typeof scValToNative>[0][], o: OpcionesXdr): bigint {
  if (o.montoStroops === undefined || o.montoStroops <= BigInt(0)) throw new ErrorXdr("Falta el monto esperado.");
  const falla = (msg: string) => {
    console.warn(`[xdr-escrow] fund rechazado: función=${JSON.stringify(funcName.slice(0, 64))} argumentos=${args.length}`);
    return new ErrorXdr(msg);
  };
  const formato = "La transacción de aporte no tiene el formato esperado.";
  if (funcName !== "fund_escrow") throw falla("La función invocada no corresponde a esta operación.");
  if (args.length !== 3) throw falla(formato);
  let aportante: string;
  let datos: unknown;
  let monto: unknown;
  try {
    aportante = Address.fromScVal(args[0]).toString();
    datos = scValToNative(args[1]);
    monto = scValToNative(args[2]);
  } catch {
    throw falla(formato);
  }
  if (typeof datos !== "object" || datos === null || Array.isArray(datos) || datos instanceof Uint8Array) throw falla(formato);
  if (typeof monto !== "bigint" || monto <= BigInt(0)) throw falla(formato);
  if (aportante !== o.fuente) throw falla("La transacción no corresponde a tu wallet como aportante.");
  if (monto !== o.montoStroops) throw falla("El monto de la transacción no coincide con el indicado.");
  return monto;
}

type OpInvocacion = {
  type: string;
  invokeContract: { contractAddress: Parameters<typeof Address.fromScAddress>[0]; functionName: unknown; args: Parameters<typeof scValToNative>[0][] };
};

/** Comprobaciones comunes: red, fuente, firma, vigencia y una sola operación. */
function leerFirmada(xdrB64: unknown, o: { fuente: string; ahora?: Date; sinVigencia?: boolean; sinFirma?: boolean }): { hash: Uint8Array; fn: OpInvocacion } {
  if (typeof xdrB64 !== "string" || xdrB64.length < 20 || xdrB64.length > 20000) throw new ErrorXdr("XDR inválido.");
  let tx;
  try {
    tx = TransactionBuilder.fromXDR(xdrB64, Networks.TESTNET);
  } catch {
    throw new ErrorXdr("XDR inválido.");
  }
  if ("innerTransaction" in tx) throw new ErrorXdr("No se aceptan transacciones envolventes.");
  if (tx.source !== o.fuente) throw new ErrorXdr("La transacción no pertenece a tu wallet.");

  const hash = tx.hash();
  let kp: Keypair;
  try { kp = Keypair.fromPublicKey(o.fuente); } catch { throw new ErrorXdr("Wallet no válida."); }
  const firmada = tx.signatures.some((s) => {
    try { return kp.verify(hash, Buffer.from(s.signature.value)); } catch { return false; }
  });
  if (!firmada && !o.sinFirma) throw new ErrorXdr("La transacción no está firmada por tu wallet.");

  const ahoraSeg = Math.floor((o.ahora ?? new Date()).getTime() / 1000);
  const tb = tx.timeBounds;
  const maxT = tb ? Number(tb.maxTime) : 0;
  // Trustless Work puede devolver XDR sin maxTime (0 = sin límite): no se rechaza, la secuencia de la cuenta y el tx_hash único frenan el replay.
  if (!o.sinVigencia && tb && Number.isFinite(maxT) && maxT > 0) {
    if (maxT < ahoraSeg) throw new ErrorXdr("La transacción expiró; vuelve a prepararla.");
    if (maxT > ahoraSeg + VENTANA_MAX_SEG) throw new ErrorXdr("La vigencia de la transacción es demasiado larga.");
  }

  const falla = () => new ErrorXdr("Las operaciones de la transacción no son las esperadas.");
  if (tx.operations.length !== 1) throw falla();
  const op = tx.operations[0];
  if (op.type !== "invokeHostFunction") throw falla();
  if (op.source !== undefined && op.source !== o.fuente) throw falla();

  return { hash, fn: op.func as unknown as OpInvocacion };
}

/**
 * Valida el XDR firmado. Lanza ErrorXdr (mensaje en español) si algo no cumple.
 * Devuelve el hash (hex), el nombre de la función y, en 'fund', el monto (args[2]) en stroops.
 */
export function validarXdrEscrow(xdrB64: unknown, o: OpcionesXdr): ResultadoXdr {
  const { hash, fn } = leerFirmada(xdrB64, o);
  const falla = () => new ErrorXdr("Las operaciones de la transacción no son las esperadas.");
  // stellar-sdk 17: unión etiquetada ({ type, invokeContract: { contractAddress, functionName, args } }).
  const esInvocacion = fn.type === "hostFunctionTypeInvokeContract";
  if (o.paso === "deploy") {
    return { hash: Buffer.from(hash).toString("hex"), funcName: esInvocacion ? String(fn.invokeContract.functionName) : fn.type };
  }
  if (!esInvocacion) throw falla();
  if (!o.escrowId) throw new ErrorXdr("Falta el contrato del escrow.");
  const inv = fn.invokeContract;
  let contrato: string;
  try { contrato = Address.fromScAddress(inv.contractAddress).toString(); } catch { throw falla(); }
  if (contrato !== o.escrowId) throw new ErrorXdr("La transacción no corresponde al escrow de esta campaña.");

  const funcName = String(inv.functionName);
  if (o.paso === "fund") {
    return { hash: Buffer.from(hash).toString("hex"), funcName, amountStroops: validarFondeo(funcName, inv.args, o) };
  }
  const nombre = funcName.toLowerCase();
  if (!TOKENS_FUNCION[o.paso].some((t) => nombre.includes(t))) throw new ErrorXdr("La función invocada no corresponde a esta operación.");

  const h: Hallazgos = { enteros: [], textos: [], direcciones: [] };
  for (const a of inv.args) {
    let nativo: unknown;
    try { nativo = scValToNative(a); } catch { continue; }
    recorrer(nativo, h);
  }

  const numericos = [...h.enteros, ...h.textos.filter((t) => /^\d{1,9}$/.test(t)).map((t) => BigInt(t))];
  if (numericos.length > 0) {
    if (o.indiceHito === undefined || !Number.isInteger(o.indiceHito) || o.indiceHito < 0) throw falla();
    if (!numericos.includes(BigInt(o.indiceHito))) throw new ErrorXdr("La transacción no corresponde a este hito.");
  }
  return { hash: Buffer.from(hash).toString("hex"), funcName };
}

export type PasoTrasladoXdr = "disputar" | "resolver" | "retirar";
export type ResultadoTraslado = { hash: string; indice: number | null; montoStroops: bigint | null };

// Firmas observadas en testnet (docs/trustless-work.md, «Cancelación»): nombre, número y posición de argumentos.
const FORMA_TRASLADO: Record<PasoTrasladoXdr, { funcion: string; args: number; firmante: number; indice: number | null; destinos: number | null }> = {
  disputar: { funcion: "dispute_milestone", args: 2, firmante: 1, indice: 0, destinos: null },
  resolver: { funcion: "resolve_milestone_dispute", args: 4, firmante: 0, indice: 1, destinos: 3 },
  retirar: { funcion: "withdraw_remaining_funds", args: 3, firmante: 0, indice: null, destinos: 2 },
};

/** Valida el XDR de disputa, resolución o retiro (firmado; `sinFirma` solo para revisar el que devuelve el proveedor). `destino` (Fondo de RS) es obligatorio si mueve fondos. */
export function validarXdrTraslado(
  xdrB64: unknown,
  o: { paso: PasoTrasladoXdr; fuente: string; escrowId: string; destino?: string; ahora?: Date; sinVigencia?: boolean; sinFirma?: boolean },
): ResultadoTraslado {
  const { hash, fn } = leerFirmada(xdrB64, o);
  const forma = FORMA_TRASLADO[o.paso];
  const falla = () => new ErrorXdr("Las operaciones de la transacción no son las esperadas.");
  if (fn.type !== "hostFunctionTypeInvokeContract") throw falla();
  const inv = fn.invokeContract;
  let contrato: string;
  try { contrato = Address.fromScAddress(inv.contractAddress).toString(); } catch { throw falla(); }
  if (contrato !== o.escrowId) throw new ErrorXdr("La transacción no corresponde al escrow de esta campaña.");
  if (String(inv.functionName) !== forma.funcion) throw new ErrorXdr("La función invocada no corresponde a esta operación.");
  if (inv.args.length !== forma.args) throw falla();
  let nativos: unknown[];
  let firmante: string;
  try {
    nativos = inv.args.map((a) => scValToNative(a));
    firmante = Address.fromScVal(inv.args[forma.firmante]).toString();
  } catch {
    throw falla();
  }
  if (firmante !== o.fuente) throw falla();

  let indice: number | null = null;
  if (forma.indice !== null) {
    const v = nativos[forma.indice];
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0) throw falla();
    indice = v;
  }
  let montoStroops: bigint | null = null;
  if (forma.destinos !== null) {
    const mapa = nativos[forma.destinos];
    if (typeof mapa !== "object" || mapa === null || Array.isArray(mapa) || mapa instanceof Uint8Array) throw falla();
    const entradas = Object.entries(mapa as Record<string, unknown>);
    if (entradas.length !== 1) throw falla();
    const [destino, monto] = entradas[0];
    if (!o.destino || destino !== o.destino) throw new ErrorXdr("El destino de la transacción no es el Fondo de RS.");
    if (typeof monto !== "bigint" || monto <= BigInt(0)) throw falla();
    montoStroops = monto;
  }
  return { hash: Buffer.from(hash).toString("hex"), indice, montoStroops };
}
