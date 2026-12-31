import Link from "next/link";
import { ETAPAS_HITO, resumenAvance, textoParaGrupo, textoParaRs, type HitoAvance } from "@/lib/dominio/ejecucion";
import { urlTx } from "@/lib/explorer";
import { estimarComision } from "@/lib/comision";
import { pesos } from "@/lib/formato";
import EnlaceExplorer from "@/components/EnlaceExplorer";

const ESTADO: Record<string, string> = { pendiente: "Pendiente", evidencia_enviada: "Evidencia enviada", aprobado: "Aprobado", liberado: "Liberado" };

/** Cuatro pasos del hito: hechos en verde, el actual resaltado. */
export function EtapasHito({ etapa }: { etapa: number }) {
  return (
    <ol className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4" aria-label="Pasos del hito">
      {ETAPAS_HITO.map((nombre, i) => {
        const hecho = etapa > i + 1;
        const actual = etapa === i + 1;
        const estilo = hecho ? "border-emerald-300 bg-emerald-50 text-emerald-900" : actual ? "border-amber-400 bg-amber-50 font-semibold text-amber-900" : "border-slate-200 text-slate-500";
        return (
          <li key={nombre} className={`rounded-lg border px-2 py-1.5 ${estilo}`} aria-current={actual ? "step" : undefined}>
            <span aria-hidden>{hecho ? "✓" : i + 1}</span> {nombre}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Avance de los hitos de una campaña en ejecución (#104, #106, #107). Con `hrefEvidencias` (vista del grupo) añade el
 * enlace para subir o ver evidencias; sin él (vista de RS) solo informa.
 */
export default function AvanceHitos({ hitos, rol, hrefEvidencias, conComision }: { hitos: HitoAvance[]; rol: "grupo" | "rs"; hrefEvidencias?: string; conComision?: boolean }) {
  const r = resumenAvance(hitos);
  const pct = r.montoTotal > 0 ? Math.round((r.montoLiberado / r.montoTotal) * 100) : 0;
  return (
    <section aria-label="Avance de los hitos" className="mt-6">
      <h2 className="text-lg font-semibold">Avance de los hitos</h2>
      <p className="mt-1 text-sm text-slate-600">
        {r.liberados} de {r.total} {r.total === 1 ? "hito liberado" : "hitos liberados"} · {pesos(r.montoLiberado)} liberados · {pesos(r.montoPorLiberar)} por liberar
      </p>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Fondos liberados">
        <div className="h-full bg-emerald-600" style={{ width: `${pct}%` }} />
      </div>
      <ul className="mt-4 space-y-4">
        {hitos.map((h) => {
          const turnoMio = h.turno === rol;
          return (
            <li key={h.id} className="rounded-xl border border-slate-200 p-4">
              <div className="flex items-start justify-between gap-3">
                <div><p className="font-semibold">Hito {h.orden}: {h.descripcion}</p><p className="text-sm text-slate-500">{pesos(h.monto)}</p>
                  {conComision && <p className="text-xs text-slate-500">Comisión aprox. {pesos(estimarComision(h.monto).comision)} · neto aprox. {pesos(Math.round(h.monto) - Math.round(estimarComision(h.monto).comision))}</p>}
                </div>
                <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">{ESTADO[h.estado] ?? h.estado}</span>
              </div>
              <EtapasHito etapa={h.etapa} />
              <p className={`mt-3 text-sm ${turnoMio ? "font-medium text-amber-900" : "text-slate-600"}`}>{rol === "grupo" ? textoParaGrupo(h) : textoParaRs(h)}</p>
              {h.ultimoRechazo && <p className="mt-1 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">Motivo del rechazo: {h.ultimoRechazo}</p>}
              {h.releaseTx && (
                <p className="mt-1 text-xs text-slate-500">
                  Liberación en la red: <EnlaceExplorer valor={h.releaseTx} href={urlTx(h.releaseTx)} className="text-emerald-700 hover:underline">{h.releaseTx.slice(0, 10)}…</EnlaceExplorer>
                </p>
              )}
              {hrefEvidencias && h.estado !== "liberado" && (
                <Link href={hrefEvidencias} className="mt-3 inline-block rounded-lg bg-emerald-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-800">
                  {h.etapa <= 2 ? (h.estado === "pendiente" ? "Subir evidencia" : "Completar este hito") : "Ver evidencias"}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
