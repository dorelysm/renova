// Validación servidor del XDR firmado de los pasos del hito (completar / aprobar / liberar) de Trustless Work.
// Delega en el validador estricto compartido (src/lib/stellar/xdr-escrow.ts).
import { validarXdrEscrow as validar, type PasoEscrow } from "@/lib/stellar/xdr-escrow";

export type PasoHito = Extract<PasoEscrow, "completar" | "aprobar" | "liberar">;

/** Verifica contenido, fuente, firma y vigencia; devuelve el hash de la transacción (hex). Lanza ErrorXdr. */
export function validarXdrEscrow(xdr: unknown, fuente: string, o: { escrowId: string; paso: PasoHito; indice: number; sinVigencia?: boolean }): string {
  return validar(xdr, { paso: o.paso, fuente, escrowId: o.escrowId, indiceHito: o.indice, sinVigencia: o.sinVigencia }).hash;
}
