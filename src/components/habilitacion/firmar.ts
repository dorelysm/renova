import { direccionPollar } from "../auth/pollar/direccion";

// Solo navegador: firma un XDR con la wallet del usuario (la plataforma nunca ve claves privadas).
export async function firmarConWallet(xdr: string): Promise<string> {
  const pollar = direccionPollar();
  if (pollar) {
    const { elegirFirmante } = await import("@/lib/stellar/firmante");
    const firmante = elegirFirmante(xdr, pollar);
    if (firmante === "ilegible") throw new Error("No se pudo leer la transacción para firmarla.");
    if (firmante === "pollar") {
      const { firmarConPollar } = await import("../auth/pollar/cliente");
      return firmarConPollar(xdr, pollar);
    }
  }
  const { StellarWalletsKit } = await import("@creit.tech/stellar-wallets-kit/sdk");
  const { defaultModules } = await import("@creit.tech/stellar-wallets-kit/modules/utils");
  const { Networks } = await import("@creit.tech/stellar-wallets-kit/types");
  StellarWalletsKit.init({ modules: defaultModules(), network: Networks.TESTNET });
  const { address } = await StellarWalletsKit.authModal();
  const { signedTxXdr } = await StellarWalletsKit.signTransaction(xdr, { networkPassphrase: Networks.TESTNET, address });
  return signedTxXdr;
}

export async function post(url: string, body?: unknown): Promise<Record<string, unknown>> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Error en la solicitud.");
  return data;
}
