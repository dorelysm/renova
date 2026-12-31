import EnlaceExplorer from "@/components/EnlaceExplorer";
import { PORCENTAJE_COMISION, tieneEscrowReal } from "@/lib/comision";
import { etiquetaCancelacion } from "@/lib/dominio/cancelacion";
import type { Transparencia } from "@/lib/dominio/transparencia";
import { urlTx } from "@/lib/explorer";
import { usdcConCop } from "@/lib/formato";

/** Cancelación y destino de lo no liberado (vistas públicas y del donador). Nunca muestra la nota de RS. */
export default function AvisoCancelacion({ t }: { t: Transparencia }) {
  if (!t.cancelacion) return null;
  // Tolerancia al redondeo a 7 decimales de los hitos; null = no se puede calcular y se mantiene el aviso de firmas.
  const sinSaldo = t.recibido === 0 || !t.escrowId || (t.pendiente != null && t.pendiente < 0.00001);
  return (
    <section aria-label="Campaña cancelada" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-950">
      <p className="font-semibold">Cancelada: {etiquetaCancelacion(t.cancelacion.categoria)}.</p>
      <p className="mt-1">
        {!sinSaldo
          ? `Lo que no se liberó a hitos no se devuelve a los donadores: está destinado al Fondo de Reciclando Sonrisas para otras campañas. Moverlo del escrow exige firmas (normalmente también la del grupo); mientras no se firme, se queda en el escrow. El protocolo descuenta aprox. ${PORCENTAJE_COMISION} de cada traslado.`
          : t.traslados.length > 0
            ? `Lo que no se liberó a hitos no se devuelve a los donadores: el saldo restante ya se trasladó al Fondo de Reciclando Sonrisas para otras campañas. El protocolo descontó aprox. ${PORCENTAJE_COMISION} de cada traslado.`
            : "No había saldo por trasladar al Fondo de Reciclando Sonrisas."}
      </p>
      {t.traslados.length > 0 && (
        <ul className="mt-2 space-y-1">
          {t.traslados.map((x) => (
            <li key={x.txHash}>
              {new Date(x.fecha).toLocaleDateString("es-CO", { timeZone: "America/Bogota" })} · {usdcConCop(x.monto, t.tasa)} al Fondo de RS ·{" "}
              <EnlaceExplorer valor={x.txHash} href={urlTx(x.txHash)} className="break-all font-mono underline">{x.txHash.slice(0, 12)}…</EnlaceExplorer>
            </li>
          ))}
        </ul>
      )}
      {t.pendiente != null && !sinSaldo && (
        <p className="mt-2 font-medium">
          Pendiente de trasladar: {usdcConCop(t.pendiente, t.tasa)}
          {t.pendiente > 0 && !tieneEscrowReal(t.escrowId) && " (dato simulado: no hay fondos reales)"}
        </p>
      )}
    </section>
  );
}
