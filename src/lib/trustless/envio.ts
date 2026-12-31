// Clasifica un envío que Trustless Work no aceptó, según lo que dice Horizon.
// Puro (sin red ni alias "@/"): se puede probar desde node.
import type { EstadoTx } from "./horizon";

export type ResultadoEnvio = "enviada" | "rechazada" | "incierta";

/**
 * En un reintento, un rechazo (p. ej. secuencia usada) no prueba nada: la transacción original pudo entrar
 * y Horizon ir atrasado. Solo un primer envío, con rechazo definitivo y sin rastro en la red, es 'rechazada'.
 */
export function clasificarEnvio(p: { horizon: EstadoTx; rechazoDefinitivo: boolean; reintento: boolean }): ResultadoEnvio {
  if (p.horizon === "exitosa") return "enviada";
  if (p.horizon === "fallida") return "rechazada";
  if (p.rechazoDefinitivo && !p.reintento && p.horizon === "no_encontrada") return "rechazada";
  return "incierta";
}
