// Sello Renova: activo clásico RENOVA emitido por la wallet de RS en Stellar testnet.
// Solo datos públicos y XDR sin firmar. La plataforma nunca guarda claves privadas (RNF-04).
// Todo vive en un archivo para poder importarlo desde node (scripts/test-stellar.mjs) sin alias.
import {
  Account,
  Asset,
  Horizon,
  Networks,
  Operation,
  TransactionBuilder,
  AuthRequiredFlag,
  AuthRevocableFlag,
  AuthClawbackEnabledFlag,
  BASE_FEE,
  type xdr,
  type Transaction,
  type FeeBumpTransaction,
} from "@stellar/stellar-sdk";

/** Error con un mensaje escrito para mostrarse al usuario. */
export class ErrorSello extends Error {}

// ---------- Configuración ----------
export const HORIZON_URL = "https://horizon-testnet.stellar.org";
export const NETWORK_PASSPHRASE = Networks.TESTNET;
export const ASSET_CODE = "RENOVA";
export const NETWORK = "testnet" as const;
const TIMEOUT_SEGUNDOS = 180;

/** Emisor por defecto (solo servidor): RENOVA_ISSUER o SEED_RS_WALLET. */
export function getIssuer(): string {
  const env = typeof process !== "undefined" ? process.env : undefined;
  const v = env?.RENOVA_ISSUER || env?.SEED_RS_WALLET || "";
  if (!esWalletValida(v)) {
    throw new Error("Falta configurar RENOVA_ISSUER (o SEED_RS_WALLET) con una wallet Stellar válida.");
  }
  return v;
}

export function esWalletValida(w: string): boolean {
  return /^G[A-Z2-7]{55}$/.test(w);
}

export function explorerUrl(wallet: string): string {
  return `https://stellar.expert/explorer/testnet/account/${wallet}`;
}

export function getServer(): Horizon.Server {
  return new Horizon.Server(HORIZON_URL);
}

function assetRenova(issuer: string): Asset {
  return new Asset(ASSET_CODE, issuer);
}

function exigirWallet(w: string, nombre: string) {
  if (!esWalletValida(w)) throw new ErrorSello(`La wallet ${nombre} no es una dirección Stellar válida.`);
}

async function cuenta(wallet: string): Promise<Account> {
  const r = await getServer().loadAccount(wallet);
  return new Account(wallet, r.sequence);
}

function aXdr(source: Account, ops: xdr.Operation[]): string {
  const b = new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: NETWORK_PASSPHRASE });
  for (const op of ops) b.addOperation(op);
  return b.setTimeout(TIMEOUT_SEGUNDOS).build().toXDR();
}

async function cargarOError(wallet: string, quien: string): Promise<Account> {
  try {
    return await cuenta(wallet);
  } catch (e) {
    if (statusDe(e) === 404) {
      throw new ErrorSello(`La cuenta ${quien} no existe en testnet. Debe fondearse primero.`);
    }
    throw new ErrorSello("No se pudo consultar la red Stellar. Intenta de nuevo.");
  }
}

// ---------- Builders (devuelven XDR base64 sin firmar) ----------

/** Estado actual de las banderas del emisor (null si la cuenta no existe). */
export async function banderasEmisor(issuer: string) {
  try {
    const a = await getServer().accounts().accountId(issuer).call();
    return {
      authRequired: a.flags.auth_required,
      authRevocable: a.flags.auth_revocable,
      clawbackEnabled: a.flags.auth_clawback_enabled,
    };
  } catch (e) {
    if (statusDe(e) === 404) return null;
    throw new ErrorSello("No se pudo consultar la red Stellar. Intenta de nuevo.");
  }
}

/**
 * Configura el emisor (AUTH_REQUIRED + AUTH_REVOCABLE + CLAWBACK_ENABLED). Firma el emisor (RS).
 * Idempotente: devuelve null si las banderas ya están puestas.
 * CLAWBACK_ENABLED exige AUTH_REVOCABLE, por eso van en la misma operación.
 */
export async function buildConfigurarEmisor(issuer: string = getIssuer()): Promise<string | null> {
  exigirWallet(issuer, "del emisor");
  const f = await banderasEmisor(issuer);
  if (!f) throw new ErrorSello("La cuenta del emisor no existe en testnet. Debe fondearse primero.");
  if (f.authRequired && f.authRevocable && f.clawbackEnabled) return null;
  const src = await cargarOError(issuer, "del emisor");
  return aXdr(src, [
    Operation.setOptions({
      setFlags: AuthRequiredFlag | AuthRevocableFlag | AuthClawbackEnabledFlag,
    }),
  ]);
}

/** Trustline del grupo hacia RENOVA:emisor. Firma la wallet del grupo. */
export async function buildTrustlineGrupo(groupWallet: string, issuer: string = getIssuer()): Promise<string> {
  exigirWallet(groupWallet, "del grupo");
  exigirWallet(issuer, "del emisor");
  const src = await cargarOError(groupWallet, "del grupo");
  return aXdr(src, [Operation.changeTrust({ asset: assetRenova(issuer) })]);
}

/** Autoriza la trustline y paga 1 RENOVA al grupo. Firma el emisor (RS). Requiere trustline previa. */
export async function buildEmitirSello(issuer: string, groupWallet: string): Promise<string> {
  exigirWallet(issuer, "del emisor");
  exigirWallet(groupWallet, "del grupo");
  const asset = assetRenova(issuer);
  const src = await cargarOError(issuer, "del emisor");
  await cargarOError(groupWallet, "del grupo");
  const cg = await getServer().accounts().accountId(groupWallet).call();
  const linea = cg.balances.find(
    (b) => "asset_code" in b && b.asset_code === ASSET_CODE && b.asset_issuer === issuer,
  );
  if (!linea) throw new ErrorSello("El grupo aún no creó la trustline de RENOVA. Debe hacerlo antes de recibir el sello.");
  return aXdr(src, [
    Operation.setTrustLineFlags({ trustor: groupWallet, asset, flags: { authorized: true } }),
    Operation.payment({ destination: groupWallet, asset, amount: "1" }),
  ]);
}

/**
 * Si la trustline del grupo admite clawback. Las trustlines creadas antes de que el emisor activara CLAWBACK_ENABLED
 * no lo admiten: ahí solo se puede desautorizar (el sello deja de figurar vigente, pero el saldo no se recupera).
 */
async function trustlineAdmiteClawback(wallet: string, issuer: string): Promise<boolean> {
  const a = await getServer().accounts().accountId(wallet).call();
  const l = a.balances.find((b) => "asset_code" in b && b.asset_code === ASSET_CODE && b.asset_issuer === issuer);
  return Boolean(l && "is_clawback_enabled" in l && l.is_clawback_enabled);
}

/** Revoca el sello: clawback del saldo (si la trustline lo admite) + desautoriza la trustline. Firma el emisor (RS). */
export async function buildRevocarSello(issuer: string, groupWallet: string): Promise<string> {
  exigirWallet(issuer, "del emisor");
  exigirWallet(groupWallet, "del grupo");
  const asset = assetRenova(issuer);
  const src = await cargarOError(issuer, "del emisor");
  const v = await verificarSello(groupWallet, issuer);
  const ops: xdr.Operation[] = [];
  if (Number(v.balance) > 0 && (await trustlineAdmiteClawback(groupWallet, issuer))) {
    ops.push(Operation.clawback({ asset, from: groupWallet, amount: v.balance }));
  }
  ops.push(Operation.setTrustLineFlags({ trustor: groupWallet, asset, flags: { authorized: false } }));
  return aXdr(src, ops);
}

// ---------- Envío ----------
/** Lo mínimo que se usa del servidor Horizon; permite probar el reintento sin red. */
export type ServidorEnvio = {
  submitTransaction(tx: Transaction | FeeBumpTransaction): Promise<{ hash: string; ledger: number }>;
  transactions(): { transaction(hash: string): { call(): Promise<{ successful?: boolean; ledger?: number }> } };
};

/**
 * Envía el XDR firmado. Es idempotente (RNF-12): si el envío falla (corte, tiempo agotado o "secuencia
 * desactualizada" porque ya se había aplicado), consulta a Horizon por el hash; si la transacción ya
 * está en la red con éxito, devuelve ese resultado en vez de un error. Así reintentar nunca duplica.
 */
export async function enviarTransaccion(
  signedXdr: string,
  servidor: ServidorEnvio = getServer() as unknown as ServidorEnvio,
): Promise<{ hash: string; ledger: number }> {
  let tx;
  try {
    tx = TransactionBuilder.fromXDR(signedXdr, NETWORK_PASSPHRASE);
  } catch {
    throw new ErrorSello("El XDR firmado no es válido.");
  }
  try {
    const r = await servidor.submitTransaction(tx);
    return { hash: r.hash, ledger: r.ledger };
  } catch (e) {
    const hash = Buffer.from(tx.hash()).toString("hex");
    try {
      const previa = await servidor.transactions().transaction(hash).call();
      if (previa?.successful === true) return { hash, ledger: Number(previa.ledger ?? 0) };
    } catch {
      // 404 (no está en la red) o Horizon no responde: se informa el error original.
    }
    throw new ErrorSello(mensajeError(e));
  }
}

type ErrHorizon = {
  response?: { status?: number; data?: { extras?: { result_codes?: { transaction?: string; operations?: string[] } } } };
};

function statusDe(e: unknown): number | undefined {
  return (e as ErrHorizon)?.response?.status;
}

function mensajeError(e: unknown): string {
  const rc = (e as ErrHorizon)?.response?.data?.extras?.result_codes;
  if (rc) {
    const ops = rc.operations ?? [];
    if (ops.includes("op_no_trust")) return "El grupo no tiene la trustline de RENOVA.";
    if (ops.includes("op_not_authorized") || ops.includes("op_line_full")) return "La trustline no está autorizada.";
    if (ops.includes("op_underfunded")) return "Fondos insuficientes para la operación.";
    if (rc.transaction === "tx_bad_auth") return "La firma no corresponde a la cuenta de origen.";
    if (rc.transaction === "tx_bad_seq") return "Número de secuencia desactualizado. Vuelve a construir la transacción.";
    if (rc.transaction === "tx_insufficient_balance" || ops.includes("op_low_reserve")) return "Saldo XLM insuficiente (reserva mínima).";
    return `La red rechazó la transacción (${[rc.transaction, ...ops].filter(Boolean).join(", ")}).`;
  }
  return "No se pudo enviar la transacción a la red Stellar.";
}

// ---------- Verificación pública ----------
export type ResultadoSello = {
  vigente: boolean;
  balance: string;
  autorizado: boolean;
  issuer: string;
  asset: typeof ASSET_CODE;
  explorerUrl: string;
  network: typeof NETWORK;
};

export async function verificarSello(wallet: string, issuer?: string): Promise<ResultadoSello> {
  const emisor = issuer ?? getIssuer();
  const base = {
    balance: "0.0000000",
    autorizado: false,
    issuer: emisor,
    asset: ASSET_CODE,
    explorerUrl: explorerUrl(wallet),
    network: NETWORK,
  } as const;
  try {
    const a = await getServer().accounts().accountId(wallet).call();
    const l = a.balances.find(
      (b) => "asset_code" in b && b.asset_code === ASSET_CODE && b.asset_issuer === emisor,
    );
    if (!l) return { ...base, vigente: false };
    const autorizado = "is_authorized" in l ? Boolean(l.is_authorized) : false;
    return { ...base, balance: l.balance, autorizado, vigente: Number(l.balance) > 0 && autorizado };
  } catch (e) {
    if (statusDe(e) === 404) return { ...base, vigente: false };
    throw new ErrorSello("No se pudo consultar la red Stellar. Intenta de nuevo.");
  }
}
