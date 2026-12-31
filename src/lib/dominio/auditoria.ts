// Auditoría en la red (#95): compara lo que muestra la transparencia de una campaña (base de la plataforma)
// con lo que hay en Stellar. Esta parte es pura: recibe lo leído de la red y devuelve filas "coincide / no coincide".
// Sin imports de runtime para poder probarla con node (scripts/test-auditoria.mjs).

/** Lo leído de la red para una transacción: null = Horizon dice que no existe; "desconocido" = no se pudo consultar. */
export type TxRed = ({ exitosa: boolean } & MovimientosTx) | null | "desconocido";

/** USDC que movió una transacción; recibidoGrupo = acreditado en la wallet del grupo (se omite si no se buscó). */
export type MovimientosTx = { acreditado: number; debitado: number; recibidoGrupo?: number };

// USDC de testnet (Circle), el mismo que usa el escrow de Trustless Work.
export const USDC_CODIGO = "USDC";
export const USDC_EMISOR = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";

export type Efecto = { type?: string; account?: string; asset_code?: string; asset_issuer?: string; amount?: string; contract?: string };

/**
 * Suma los efectos en USDC de una transacción: lo que entró y salió del escrow (efectos de contrato) y lo que llegó
 * a la wallet del grupo (account_credited, que no trae `contract`).
 */
export function sumarEfectos(efectos: Efecto[], escrowId: string | null, grupoWallet: string | null): MovimientosTx {
  let acreditado = 0;
  let debitado = 0;
  let recibidoGrupo = 0;
  for (const e of efectos) {
    if (e.asset_code !== USDC_CODIGO || e.asset_issuer !== USDC_EMISOR) continue;
    if (grupoWallet && e.type === "account_credited" && e.account === grupoWallet) recibidoGrupo += Number(e.amount);
    if (!e.contract || e.contract !== escrowId) continue;
    if (e.type === "contract_credited") acreditado += Number(e.amount);
    if (e.type === "contract_debited") debitado += Number(e.amount);
  }
  return { acreditado, debitado, recibidoGrupo };
}

export type DatosRed = {
  txs: Record<string, TxRed>;
  /** Saldo en USDC del contrato escrow; null si no se pudo leer. */
  saldoEscrow: number | null;
};

export type EntradaAuditoria = {
  escrowId: string | null;
  moneda: "COP" | "USDC";
  recibido: number;
  liberado: number | null;
  aportes: { monto: number; txHash: string }[];
  hitos: { orden: number; estado: string; monto: number; releaseTxHash: string | null }[];
  /** Traslados al Fondo de RS (campañas canceladas). */
  traslados?: { monto: number; txHash: string }[];
};

export type EstadoFila = "coincide" | "difiere" | "no_encontrada" | "simulado" | "sin_dato";

export type FilaAuditoria = {
  concepto: string;
  /** Valor en la plataforma (USDC). */
  enBase: number | null;
  /** Valor en la red (USDC). */
  enRed: number | null;
  estado: EstadoFila;
  txHash: string | null;
  /** Solo en liberaciones y leído de la red: USDC que llegó a la wallet del grupo. */
  recibioGrupo?: number;
  /** Debitado del escrow menos lo que recibió el grupo. */
  comision?: number;
};

export type Auditoria = {
  filas: FilaAuditoria[];
  resumen: { coinciden: number; difieren: number; sinDato: number; simulados: number };
};

export const PREFIJO_SIMULADO = "SIMULADO-";
const TOLERANCIA = 1e-6; // los montos de Stellar tienen 7 decimales

const igual = (a: number, b: number) => Math.abs(a - b) <= TOLERANCIA;
const redondear = (n: number) => Math.round(n * 1e7) / 1e7;

/** Neto y comisión de una liberación; vacío si la red no muestra un abono válido al grupo (nunca se inventa). */
function netoYComision({ debitado, recibidoGrupo }: MovimientosTx): { recibioGrupo?: number; comision?: number } {
  if (!recibidoGrupo || !(recibidoGrupo > 0) || !(debitado > 0)) return {};
  const comision = redondear(debitado - recibidoGrupo);
  return comision >= 0 ? { recibioGrupo: redondear(recibidoGrupo), comision } : {};
}
export const esHashReal = (h: string | null | undefined): h is string => !!h && /^[0-9a-f]{64}$/i.test(h);

/** Hashes reales que hay que consultar en Horizon (los simulados y los vacíos se saltan). */
export function hashesAConsultar(e: EntradaAuditoria): string[] {
  const hs = [...e.aportes.map((a) => a.txHash), ...e.hitos.filter((h) => h.estado === "liberado").map((h) => h.releaseTxHash), ...(e.traslados ?? []).map((t) => t.txHash)];
  return [...new Set(hs.filter(esHashReal))];
}

function filaTx(concepto: string, enBase: number | null, hash: string | null, datos: DatosRed, campo: "acreditado" | "debitado"): FilaAuditoria {
  const f = (estado: EstadoFila, enRed: number | null): FilaAuditoria => ({ concepto, enBase, enRed, estado, txHash: hash });
  if (!hash) return f("sin_dato", null);
  if (hash.startsWith(PREFIJO_SIMULADO)) return f("simulado", null);
  if (!esHashReal(hash)) return f("sin_dato", null);
  const tx = datos.txs[hash];
  if (tx === undefined || tx === "desconocido") return f("sin_dato", null);
  if (tx === null) return f("no_encontrada", null);
  if (!tx.exitosa) return f("difiere", 0);
  const enRed = tx[campo];
  const fila = enBase == null ? f("sin_dato", enRed) : f(igual(enBase, enRed) ? "coincide" : "difiere", enRed);
  return campo === "debitado" ? { ...fila, ...netoYComision(tx) } : fila;
}

export function compararAuditoria(e: EntradaAuditoria, datos: DatosRed): Auditoria {
  const filas: FilaAuditoria[] = [];
  e.aportes.forEach((a, i) => filas.push(filaTx(`Aporte ${i + 1}`, a.monto, a.txHash, datos, "acreditado")));
  for (const h of e.hitos.filter((x) => x.estado === "liberado")) {
    // Los montos de los hitos solo son comparables si la campaña los tiene en USDC.
    filas.push(filaTx(`Liberación del hito ${h.orden}`, e.moneda === "USDC" ? h.monto : null, h.releaseTxHash, datos, "debitado"));
  }
  const traslados = e.traslados ?? [];
  traslados.forEach((t, i) => filas.push(filaTx(`Traslado al Fondo de RS ${i + 1}`, t.monto, t.txHash, datos, "debitado")));
  if (e.escrowId && e.liberado != null) {
    const esperado = Math.max(0, redondear(e.recibido - e.liberado - traslados.reduce((s, t) => s + t.monto, 0)));
    const real = datos.saldoEscrow;
    const simulado = e.escrowId.startsWith(PREFIJO_SIMULADO);
    filas.push({
      concepto: traslados.length ? "Saldo del escrow (recibido − liberado − trasladado)" : "Saldo del escrow (recibido − liberado)",
      enBase: esperado,
      enRed: simulado ? null : real,
      estado: simulado ? "simulado" : real == null ? "sin_dato" : igual(esperado, real) ? "coincide" : "difiere",
      txHash: null,
    });
  }
  const cuenta = (...s: EstadoFila[]) => filas.filter((f) => s.includes(f.estado)).length;
  return { filas, resumen: { coinciden: cuenta("coincide"), difieren: cuenta("difiere", "no_encontrada"), sinDato: cuenta("sin_dato"), simulados: cuenta("simulado") } };
}
