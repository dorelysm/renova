"use client";

import { useState } from "react";
import type { Auditoria, EstadoFila } from "@/lib/dominio/auditoria";
import { urlTx } from "@/lib/explorer";

type Resultado = Auditoria & { consultadoEn: string };

const usdc = (n: number | null) => (n == null ? "—" : `${n.toLocaleString("es-CO", { maximumFractionDigits: 7 })} USDC`);
const ETIQUETA: Record<EstadoFila, { texto: string; clase: string }> = {
  coincide: { texto: "Coincide", clase: "bg-emerald-100 text-emerald-800" },
  difiere: { texto: "No coincide", clase: "bg-red-100 text-red-800" },
  no_encontrada: { texto: "No está en la red", clase: "bg-red-100 text-red-800" },
  simulado: { texto: "Dato simulado", clase: "bg-slate-100 text-slate-700" },
  sin_dato: { texto: "Sin dato", clase: "bg-amber-100 text-amber-900" },
};

/** Compara la transparencia de la campaña con Stellar testnet, en vivo (#95). */
export default function AuditarRed({ campanaId }: { campanaId: string }) {
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<Resultado | null>(null);

  async function auditar() {
    setCargando(true);
    setError(null);
    try {
      const r = await fetch(`/api/campanas/${campanaId}/auditoria`, { cache: "no-store" });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error(j?.error ?? "No se pudo consultar la red.");
      setRes(j as Resultado);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo consultar la red.");
    } finally {
      setCargando(false);
    }
  }

  const r = res?.resumen;
  return (
    <section aria-label="Auditar en la red" className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5">
      <h2 className="font-display text-lg font-bold text-emerald-900">Auditar en la red</h2>
      <p className="mt-1 text-sm text-slate-700">
        No tienes que creerle a la plataforma: este botón lee Stellar testnet ahora mismo y compara cada aporte, cada liberación y el saldo del escrow con las cifras de esta página.
      </p>
      <button type="button" onClick={auditar} disabled={cargando} className="mt-3 rounded-full bg-emerald-700 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60">
        {cargando ? "Consultando la red…" : res ? "Volver a auditar" : "Auditar en la red"}
      </button>

      <div aria-live="polite">
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
        {res && r && (
          <div className="mt-4">
            <p className="text-sm font-medium text-slate-800">
              {r.difieren > 0
                ? `${r.difieren} ${r.difieren === 1 ? "cifra no coincide" : "cifras no coinciden"} con la red.`
                : r.coinciden > 0
                  ? "Todo lo que se pudo comprobar coincide con la red."
                  : "No hay movimientos reales para comprobar todavía."}
              <span className="font-normal text-slate-600"> · {r.coinciden} coinciden{r.simulados > 0 ? ` · ${r.simulados} simulados` : ""}{r.sinDato > 0 ? ` · ${r.sinDato} sin dato` : ""}</span>
            </p>
            {res.filas.length > 0 && (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[32rem] text-left text-sm">
                  <thead className="text-xs text-slate-600">
                    <tr><th className="py-1 pr-3 font-medium">Concepto</th><th className="py-1 pr-3 font-medium">En la plataforma</th><th className="py-1 pr-3 font-medium">En Stellar</th><th className="py-1 font-medium">Resultado</th></tr>
                  </thead>
                  <tbody>
                    {res.filas.map((f, i) => (
                      <tr key={i} className="border-t border-emerald-100 align-top">
                        <td className="py-2 pr-3">
                          {f.concepto}
                          {f.txHash && /^[0-9a-f]{64}$/i.test(f.txHash) && <> · <a className="text-emerald-700 underline" href={urlTx(f.txHash)} target="_blank" rel="noopener noreferrer">ver transacción</a></>}
                        </td>
                        <td className="py-2 pr-3">{usdc(f.enBase)}</td>
                        <td className="py-2 pr-3">
                          {usdc(f.enRed)}
                          {f.recibioGrupo != null && f.comision != null && (
                            <span className="block text-xs text-slate-600">recibió el grupo {usdc(f.recibioGrupo)} · comisión {usdc(f.comision)}</span>
                          )}
                        </td>
                        <td className="py-2"><span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${ETIQUETA[f.estado].clase}`}>{ETIQUETA[f.estado].texto}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-2 text-xs text-slate-600">Consultado el {new Date(res.consultadoEn).toLocaleString("es-CO", { timeZone: "America/Bogota" })} (hora de Colombia). Solo se leen datos públicos de la red de pruebas.</p>
          </div>
        )}
      </div>
    </section>
  );
}
