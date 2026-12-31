// Validación servidor de XDR firmados por el usuario y consulta de trustline (solo datos públicos).
import {
  TransactionBuilder,
  Asset,
  Keypair,
  AuthRequiredFlag,
  AuthRevocableFlag,
  AuthClawbackEnabledFlag,
} from "@stellar/stellar-sdk";
import { ASSET_CODE, ErrorSello, NETWORK_PASSPHRASE, getServer } from "@/lib/stellar/sello";

export type TipoTx = "trustline" | "configurar" | "emision" | "revocacion";

/** Verifica fuente y operaciones exactas del XDR firmado antes de enviarlo. Lanza ErrorSello si no cumple. */
export function validarXdrFirmado(
  xdr: unknown,
  tipo: TipoTx,
  o: { fuente: string; issuer: string; grupoWallet?: string },
): void {
  if (typeof xdr !== "string" || xdr.length < 20 || xdr.length > 20000) throw new ErrorSello("XDR inválido.");
  let tx;
  try {
    tx = TransactionBuilder.fromXDR(xdr, NETWORK_PASSPHRASE);
  } catch {
    throw new ErrorSello("XDR inválido.");
  }
  if ("innerTransaction" in tx) throw new ErrorSello("No se aceptan transacciones envolventes.");
  if (tx.source !== o.fuente) throw new ErrorSello("La transacción no pertenece a tu wallet.");
  if (tx.signatures.length === 0) throw new ErrorSello("La transacción no está firmada.");
  const kp = Keypair.fromPublicKey(o.fuente);
  const hash = tx.hash();
  const firmaValida = tx.signatures.some((s) => {
    try {
      return kp.verify(hash, Buffer.from(s.signature.value));
    } catch {
      return false;
    }
  });
  if (!firmaValida) throw new ErrorSello("La firma de la transacción no corresponde a tu wallet.");
  const ops = tx.operations;
  if (ops.some((op) => op.source !== undefined && op.source !== o.fuente)) throw new ErrorSello("Operaciones no permitidas.");
  const mismo = (a: Asset) => a.getCode() === ASSET_CODE && a.getIssuer() === o.issuer;
  const falla = () => new ErrorSello("Las operaciones de la transacción no son las esperadas.");

  if (tipo === "trustline") {
    if (ops.length !== 1 || ops[0].type !== "changeTrust") throw falla();
    const op = ops[0];
    if (!(op.line instanceof Asset) || !mismo(op.line)) throw falla();
  } else if (tipo === "configurar") {
    if (ops.length !== 1 || ops[0].type !== "setOptions") throw falla();
    const so = ops[0];
    if (so.setFlags !== (AuthRequiredFlag | AuthRevocableFlag | AuthClawbackEnabledFlag)) throw falla();
    const otros = [
      so.clearFlags,
      so.masterWeight,
      so.lowThreshold,
      so.medThreshold,
      so.highThreshold,
      so.signer,
      so.homeDomain,
      so.inflationDest,
    ];
    if (otros.some((v) => v !== undefined)) throw falla();
  } else if (tipo === "revocacion") {
    // [clawback]? + setTrustLineFlags(deauthorize); el clawback solo existe si el grupo tiene saldo.
    if (ops.length < 1 || ops.length > 2) throw falla();
    const flag = ops[ops.length - 1];
    if (flag.type !== "setTrustLineFlags") throw falla();
    if (flag.trustor !== o.grupoWallet || !mismo(flag.asset) || flag.flags.authorized !== false) throw falla();
    if (ops.length === 2) {
      const c = ops[0];
      if (c.type !== "clawback" || c.from !== o.grupoWallet || !mismo(c.asset)) throw falla();
    }
  } else {
    if (ops.length !== 2 || ops[0].type !== "setTrustLineFlags" || ops[1].type !== "payment") throw falla();
    const [a, b] = ops;
    if (a.trustor !== o.grupoWallet || !mismo(a.asset) || a.flags.authorized !== true) throw falla();
    if (b.destination !== o.grupoWallet || !mismo(b.asset) || Number(b.amount) !== 1) throw falla();
  }
}

/** ¿La wallet ya creó la trustline hacia RENOVA:issuer? */
export async function tieneTrustline(wallet: string, issuer: string): Promise<boolean> {
  try {
    const a = await getServer().accounts().accountId(wallet).call();
    return a.balances.some((b) => "asset_code" in b && b.asset_code === ASSET_CODE && b.asset_issuer === issuer);
  } catch {
    return false;
  }
}
