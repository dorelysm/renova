import { Networks, TransactionBuilder } from "@stellar/stellar-sdk";

export type Firmante = "pollar" | "wallet" | "ilegible";

/** Con qué se firma un XDR, según su cuenta de origen y la dirección de Pollar recordada. */
export function elegirFirmante(xdr: string, direccionPollar: string | null): Firmante {
  if (!direccionPollar) return "wallet";
  try {
    const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
    const origen = "innerTransaction" in tx ? tx.innerTransaction.source : tx.source;
    return origen === direccionPollar ? "pollar" : "wallet";
  } catch {
    // Sin saber el origen no se puede caer a otra wallet.
    return "ilegible";
  }
}
