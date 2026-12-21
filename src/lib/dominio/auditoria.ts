// Auditoría en la red (#95): compara lo que muestra la transparencia de una campaña (base de la plataforma)
// con lo que hay en Stellar. Esta parte es pura: recibe lo leído de la red y devuelve filas "coincide / no coincide".
// Sin imports de runtime para poder probarla con node (scripts/test-auditoria.mjs).

/** Lo leído de la red para una transacción: null = Horizon dice que no existe; "desconocido" = no se pudo consultar. */
export type TxRed = { exitosa: boolean; acreditado: number; debitado: number } | null | "desconocido";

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
};

export type Auditoria = {
  filas: FilaAuditoria[];
  resumen: { coinciden: number; difieren: number; sinDato: number; simulados: number };
};

export const PREFIJO_SIMULADO = "SIMULADO-";
const TOLERANCIA = 1e-6; // los montos de Stellar tienen 7 decimales

const igual = (a: number, b: number) => Math.abs(a - b) <= TOLERANCIA;
export const esHashReal = (h: string | null | undefined): h is string => !!h && /^[0-9a-f]{64}$/i.test(h);

/** Hashes reales que hay que consultar en Horizon (los simulados y los vacíos se saltan). */
export function hashesAConsultar(e: EntradaAuditoria): string[] {
  const hs = [...e.aportes.map((a) => a.txHash), ...e.hitos.filter((h) => h.estado === "liberado").map((h) => h.releaseTxHash)];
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
  if (enBase == null) return f("sin_dato", enRed);
  return f(igual(enBase, enRed) ? "coincide" : "difiere", enRed);
}

export function compararAuditoria(e: EntradaAuditoria, datos: DatosRed): Auditoria {
  const filas: FilaAuditoria[] = [];
  e.aportes.forEach((a, i) => filas.push(filaTx(`Aporte ${i + 1}`, a.monto, a.txHash, datos, "acreditado")));
  for (const h of e.hitos.filter((x) => x.estado === "liberado")) {
    // Los montos de los hitos solo son comparables si la campaña los tiene en USDC.
    filas.push(filaTx(`Liberación del hito ${h.orden}`, e.moneda === "USDC" ? h.monto : null, h.releaseTxHash, datos, "debitado"));
  }
  if (e.escrowId && e.liberado != null) {
    const esperado = Math.max(0, e.recibido - e.liberado);
    const real = datos.saldoEscrow;
    const simulado = e.escrowId.startsWith(PREFIJO_SIMULADO);
    filas.push({
      concepto: "Saldo del escrow (recibido − liberado)",
      enBase: esperado,
      enRed: simulado ? null : real,
      estado: simulado ? "simulado" : real == null ? "sin_dato" : igual(esperado, real) ? "coincide" : "difiere",
      txHash: null,
    });
  }
  const cuenta = (...s: EstadoFila[]) => filas.filter((f) => s.includes(f.estado)).length;
  return { filas, resumen: { coinciden: cuenta("coincide"), difieren: cuenta("difiere", "no_encontrada"), sinDato: cuenta("sin_dato"), simulados: cuenta("simulado") } };
}
