// Lectura pública de Stellar testnet para "Auditar en la red" (#95). Solo lectura: sin claves ni firmas.
import { Account, Address, Asset, BASE_FEE, Contract, Networks, TransactionBuilder, rpc, scValToNative } from "@stellar/stellar-sdk";
import { HORIZON_URL } from "@/lib/stellar/sello";
import { esHashReal, hashesAConsultar, type DatosRed, type EntradaAuditoria, type TxRed } from "@/lib/dominio/auditoria";

const RPC_URL = "https://soroban-testnet.stellar.org";
// USDC de testnet (Circle), el mismo que usa el escrow de Trustless Work.
const USDC_CODIGO = "USDC";
const USDC_EMISOR = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const CUENTA_LECTURA = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7"; // solo para simular lecturas; no firma nada

type Efecto = { type?: string; asset_code?: string; asset_issuer?: string; amount?: string; contract?: string };

async function leerTx(hash: string, escrowId: string | null): Promise<TxRed> {
  try {
    const rt = await fetch(`${HORIZON_URL}/transactions/${hash}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (rt.status === 404) return null;
    if (!rt.ok) return "desconocido";
    const tx = (await rt.json()) as { successful?: boolean };
    if (tx.successful !== true) return { exitosa: false, acreditado: 0, debitado: 0 };
    const re = await fetch(`${HORIZON_URL}/transactions/${hash}/effects?limit=200`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!re.ok) return "desconocido";
    const efectos = ((await re.json()) as { _embedded?: { records?: Efecto[] } })._embedded?.records ?? [];
    let acreditado = 0;
    let debitado = 0;
    for (const e of efectos) {
      if (e.asset_code !== USDC_CODIGO || e.asset_issuer !== USDC_EMISOR || !e.contract || e.contract !== escrowId) continue;
      if (e.type === "contract_credited") acreditado += Number(e.amount);
      if (e.type === "contract_debited") debitado += Number(e.amount);
    }
    return { exitosa: true, acreditado, debitado };
  } catch (e) {
    console.error("[auditoria] no se pudo leer la transacción:", e instanceof Error ? e.message : String(e));
    return "desconocido";
  }
}

/** Saldo en USDC de un contrato: simula SAC.balance(contrato) en Soroban RPC. */
async function leerSaldo(escrowId: string): Promise<number | null> {
  try {
    const sac = new Asset(USDC_CODIGO, USDC_EMISOR).contractId(Networks.TESTNET);
    const tx = new TransactionBuilder(new Account(CUENTA_LECTURA, "0"), { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
      .addOperation(new Contract(sac).call("balance", new Address(escrowId).toScVal()))
      .setTimeout(30)
      .build();
    const r = await new rpc.Server(RPC_URL).simulateTransaction(tx);
    if (!rpc.Api.isSimulationSuccess(r) || !r.result) return null;
    return Number(scValToNative(r.result.retval)) / 1e7;
  } catch (e) {
    console.error("[auditoria] no se pudo leer el saldo del escrow:", e instanceof Error ? e.message : String(e));
    return null;
  }
}

export async function leerRed(e: EntradaAuditoria): Promise<DatosRed> {
  const escrow = e.escrowId && /^C[A-Z2-7]{55}$/.test(e.escrowId) ? e.escrowId : null;
  const hashes = hashesAConsultar(e).filter(esHashReal);
  const [txs, saldoEscrow] = await Promise.all([
    Promise.all(hashes.map(async (h) => [h, await leerTx(h, escrow)] as const)),
    escrow ? leerSaldo(escrow) : Promise.resolve(null),
  ]);
  return { txs: Object.fromEntries(txs), saldoEscrow };
}
