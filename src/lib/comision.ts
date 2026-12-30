// Comisión del protocolo Trustless Work al liberar un hito (valor observado en testnet). Solo para estimaciones:
// la cifra real se lee de la red en "Auditar en la red". Sin imports para probarlo con node.
export const COMISION_PROTOCOLO = 0.003;
export const PORCENTAJE_COMISION = `${(COMISION_PROTOCOLO * 100).toLocaleString("es-CO")} %`;

const redondear = (n: number) => Math.round(n * 1e7) / 1e7;

export function estimarComision(monto: number): { comision: number; neto: number } {
  const comision = redondear(monto * COMISION_PROTOCOLO);
  return { comision, neto: redondear(monto - comision) };
}

/** USDC sin truncar (7 decimales, la precisión de Stellar). */
export const usdcExacto = (n: number) => `${n.toLocaleString("es-CO", { maximumFractionDigits: 7 })} USDC`;

/** Los escrows simulados de la demo (o ausentes) no muestran estimaciones. */
export const tieneEscrowReal = (escrowId: string | null | undefined) => !!escrowId && !escrowId.startsWith("SIMULADO-");
