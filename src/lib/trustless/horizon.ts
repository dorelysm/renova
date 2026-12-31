// Consulta pública a Horizon (testnet) para saber si una transacción ya quedó en la red.
import { HORIZON_URL } from "@/lib/stellar/sello";
import { compararTransferencia, salidaDeContrato, type TransferenciaEsperada } from "./transferencia";

export type EstadoTx = "exitosa" | "fallida" | "no_encontrada" | "desconocido";

/** GET {horizon}/transactions/{hash}: 200+successful -> exitosa; 200 sin éxito -> fallida; 404 -> no_encontrada. */
export async function estadoTransaccion(hash: string): Promise<EstadoTx> {
  if (!/^[0-9a-f]{64}$/i.test(hash)) return "desconocido";
  try {
    const res = await fetch(`${HORIZON_URL}/transactions/${hash}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (res.status === 404) return "no_encontrada";
    if (!res.ok) return "desconocido";
    const j = (await res.json().catch(() => null)) as { successful?: unknown } | null;
    if (j?.successful === true) return "exitosa";
    return j?.successful === false ? "fallida" : "desconocido";
  } catch (e) {
    console.error("[horizon] no se pudo consultar la transacción:", e instanceof Error ? e.message : String(e));
    return "desconocido";
  }
}

export type EstadoTransferencia = "coincide" | "monto_distinto" | "fallida" | "no_visible";

async function leerTransferencia(hash: string, e: TransferenciaEsperada): Promise<EstadoTransferencia> {
  const estado = await estadoTransaccion(hash);
  if (estado === "fallida") return "fallida";
  if (estado !== "exitosa") return "no_visible";
  try {
    const res = await fetch(`${HORIZON_URL}/transactions/${hash}/operations?limit=200`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!res.ok) return "no_visible";
    const ops = ((await res.json()) as { _embedded?: { records?: unknown } })._embedded?.records;
    if (!Array.isArray(ops) || ops.length === 0) return "no_visible";
    return compararTransferencia(ops, e);
  } catch (err) {
    console.error("[horizon] no se pudieron consultar las operaciones:", err instanceof Error ? err.message : String(err));
    return "no_visible";
  }
}

/** Verifica en la red la transferencia del aporte; si aún no es visible, reintenta unos segundos. */
export async function verificarTransferencia(hash: string, e: TransferenciaEsperada, intentos = 4): Promise<EstadoTransferencia> {
  let r = await leerTransferencia(hash, e);
  for (let i = 1; i < intentos && r === "no_visible"; i++) {
    await new Promise((ok) => setTimeout(ok, 1500));
    r = await leerTransferencia(hash, e);
  }
  return r;
}

/** USDC (stroops) que una transacción exitosa sacó del escrow hacia `destino`. null si aún no se ve en la red. */
export async function leerSalidaEscrow(hash: string, contrato: string, destino: string, intentos = 4): Promise<bigint | null> {
  for (let i = 0; i < intentos; i++) {
    if (i > 0) await new Promise((ok) => setTimeout(ok, 1500));
    try {
      if ((await estadoTransaccion(hash)) !== "exitosa") continue;
      const res = await fetch(`${HORIZON_URL}/transactions/${hash}/operations?limit=200`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (!res.ok) continue;
      const ops = ((await res.json()) as { _embedded?: { records?: unknown } })._embedded?.records;
      const salida = Array.isArray(ops) ? salidaDeContrato(ops, contrato, destino) : null;
      if (salida) return salida.salidoStroops;
    } catch (err) {
      console.error("[horizon] no se pudieron consultar las operaciones:", err instanceof Error ? err.message : String(err));
    }
  }
  return null;
}
