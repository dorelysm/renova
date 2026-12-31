// Cliente servidor para la API REST de Trustless Work (sin dependencias).
// Nunca maneja claves privadas: devuelve XDR sin firmar y envía el firmado.
import type {
  ApproveMilestoneInput,
  ChangeMilestoneStatusInput,
  DeployMultiReleaseInput,
  DisputeMilestoneInput,
  EscrowInfo,
  FundEscrowInput,
  ReleaseMilestoneInput,
  ResolveDisputeInput,
  SendTransactionResult,
  UnsignedTx,
  WithdrawInput,
} from "./types";

/** Mensaje genérico para el cliente: el detalle del proveedor solo se registra en el servidor. */
export const MSG_TRUSTLESS = "No se pudo completar la operación con Trustless Work. Intenta de nuevo.";

export class TrustlessError extends Error {
  constructor(
    detalle: string,
    public readonly status?: number,
  ) {
    super(MSG_TRUSTLESS);
    this.name = "TrustlessError";
    this.detalle = detalle;
  }
  /** Detalle del proveedor: SOLO para logs del servidor; no devolver al cliente. */
  readonly detalle: string;
}

/** Registra el detalle en el servidor (nunca incluye la llave) y devuelve el error genérico. */
function fallar(detalle: string, status?: number): TrustlessError {
  console.error(`[trustless] ${status ?? "-"} ${detalle}`);
  return new TrustlessError(detalle, status);
}

function config(): { url: string; key: string } {
  const url = process.env.TRUSTLESS_API_URL?.trim();
  const key = process.env.TRUSTLESS_API_KEY?.trim();
  if (!url) throw fallar("Falta la variable de entorno TRUSTLESS_API_URL.");
  if (!key) throw fallar("Falta la variable de entorno TRUSTLESS_API_KEY.");
  return { url: url.replace(/\/+$/, ""), key };
}

async function request<T>(
  method: "GET" | "POST",
  path: string,
  body?: unknown,
): Promise<T> {
  const { url, key } = config();
  let res: Response;
  try {
    res = await fetch(`${url}${path}`, {
      method,
      headers: { "Content-Type": "application/json", "x-api-key": key },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(30000),
    });
  } catch (e) {
    throw fallar(`No se pudo conectar: ${e instanceof Error ? e.message : String(e)}`);
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const msg =
      data && typeof data === "object" && "message" in data
        ? String((data as { message: unknown }).message)
        : text.slice(0, 300);
    throw fallar(`${method} ${path.split("?")[0]} respondió ${res.status}: ${msg}`, res.status);
  }
  return data as T;
}

async function unsigned(path: string, body: unknown): Promise<UnsignedTx> {
  const r = await request<{ unsignedTransaction?: string }>("POST", path, body);
  if (!r?.unsignedTransaction) {
    throw fallar("No devolvió unsignedTransaction.");
  }
  return { xdr: r.unsignedTransaction };
}

const idx = (n: number | string) => String(n);

/** Despliega un escrow multi-release. Firma: `signer` (RS). */
export function deployMultiReleaseEscrow(input: DeployMultiReleaseInput) {
  return unsigned("/deployer/multi-release", input);
}

/** Fondea el escrow. Firma: `signer` (donante). */
export function fundEscrow(input: FundEscrowInput) {
  return unsigned("/escrow/multi-release/fund-escrow", input);
}

/** Cambia estado y evidencia de un hito. Firma: grupo (serviceProvider). */
export function changeMilestoneStatus(input: ChangeMilestoneStatusInput) {
  return unsigned("/escrow/multi-release/change-milestone-status", {
    ...input,
    milestoneIndex: idx(input.milestoneIndex),
  });
}

/** Aprueba un hito. Firma: approver (RS). */
export function approveMilestone(input: ApproveMilestoneInput) {
  return unsigned("/escrow/multi-release/approve-milestone", {
    ...input,
    milestoneIndex: idx(input.milestoneIndex),
  });
}

/** Libera los fondos de un hito. Firma: releaseSigner (RS). */
export function releaseMilestoneFunds(input: ReleaseMilestoneInput) {
  return unsigned("/escrow/multi-release/release-milestone-funds", {
    ...input,
    milestoneIndex: idx(input.milestoneIndex),
  });
}

/** Abre la disputa de un hito. Firma: `signer` (no puede ser el disputeResolver). */
export function disputeMilestone(input: DisputeMilestoneInput) {
  return unsigned("/escrow/multi-release/dispute-milestone", {
    ...input,
    milestoneIndex: idx(input.milestoneIndex),
  });
}

/** Resuelve un hito en disputa. Firma: disputeResolver (RS). */
export function resolveMilestoneDispute(input: ResolveDisputeInput) {
  return unsigned("/escrow/multi-release/resolve-milestone-dispute", {
    ...input,
    milestoneIndex: idx(input.milestoneIndex),
  });
}

/** Retira el sobrante (todos los hitos liberados o resueltos). Firma: disputeResolver (RS). */
export function withdrawRemainingFunds(input: WithdrawInput) {
  return unsigned("/escrow/multi-release/withdraw-remaining-funds", input);
}

/** Envía a la red el XDR ya firmado por la wallet del usuario. */
export function sendSignedTransaction(
  signedXdr: string,
): Promise<SendTransactionResult> {
  return request<SendTransactionResult>("POST", "/helper/send-transaction", {
    signedXdr,
  });
}

/** Consulta un escrow por contractId (indexador). */
export async function getEscrow(
  contractId: string,
  validateOnChain = false,
): Promise<EscrowInfo | null> {
  const q = new URLSearchParams();
  q.append("contractIds[]", contractId);
  if (validateOnChain) q.set("validateOnChain", "true");
  const r = await request<EscrowInfo[]>(
    "GET",
    `/helper/get-escrow-by-contract-ids?${q.toString()}`,
  );
  return Array.isArray(r) && r.length > 0 ? r[0] : null;
}

/**
 * Convierte COP a USDC con tasa fija (COP por 1 USDC), redondeo a 7 decimales
 * (precisión de Stellar). Ej.: copToUsdc(100000, 4000) === 25.
 */
export function copToUsdc(cop: number, tasa: number): number {
  if (!Number.isFinite(cop) || cop < 0) {
    throw new RangeError("El monto en COP debe ser un número no negativo.");
  }
  if (!Number.isFinite(tasa) || tasa <= 0) {
    throw new RangeError("La tasa COP/USDC debe ser mayor que cero.");
  }
  return Math.round((cop / tasa) * 1e7) / 1e7;
}
