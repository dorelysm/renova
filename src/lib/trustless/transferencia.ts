// Comprueba en las operaciones de Horizon que el aporte movió exactamente el USDC declarado.
// Puro (sin red ni alias "@/"): se puede probar desde node.

// USDC de testnet (mismo emisor que USDC_TESTNET en dominio/escrow.ts).
const USDC_CODIGO = "USDC";
const USDC_EMISOR = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";

export type TransferenciaEsperada = { donante: string; contrato: string; montoStroops: bigint };

type Cambio = { type?: unknown; from?: unknown; to?: unknown; amount?: unknown; asset_code?: unknown; asset_issuer?: unknown };

/** Cadena decimal (hasta 7 decimales) -> stroops, sin flotantes. null si no es válida. */
export function decimalAStroops(v: unknown): bigint | null {
  const m = typeof v === "string" ? /^(\d+)(?:\.(\d{1,7}))?$/.exec(v) : null;
  return m ? BigInt(m[1]) * BigInt(10000000) + BigInt((m[2] ?? "").padEnd(7, "0")) : null;
}

/** "coincide" solo si la única transferencia que sale del donante es la esperada. */
export function compararTransferencia(operaciones: unknown[], e: TransferenciaEsperada): "coincide" | "monto_distinto" {
  const salidas = operaciones
    .flatMap((op) => {
      const c = (op as { asset_balance_changes?: unknown } | null)?.asset_balance_changes;
      return Array.isArray(c) ? (c as (Cambio | null)[]) : [];
    })
    .filter((c): c is Cambio => c?.type === "transfer" && c.from === e.donante);
  if (salidas.length !== 1) return "monto_distinto";
  const [t] = salidas;
  const ok = t.asset_code === USDC_CODIGO && t.asset_issuer === USDC_EMISOR && t.to === e.contrato && decimalAStroops(t.amount) === e.montoStroops;
  return ok ? "coincide" : "monto_distinto";
}
