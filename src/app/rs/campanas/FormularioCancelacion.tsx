"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { post } from "@/components/habilitacion/firmar";

// RS: cancela una campaña publicada o en ejecución. El motivo es público; la nota, privada.
export default function FormularioCancelacion({ campanaId, opciones }: { campanaId: string; opciones: { valor: string; etiqueta: string }[] }) {
  const router = useRouter();
  const [categoria, setCategoria] = useState("");
  const [nota, setNota] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancelar() {
    if (!window.confirm("¿Cancelar la campaña? No se puede deshacer.")) return;
    setOcupado(true);
    setError(null);
    try {
      await post("/api/campanas/cancelar", { campanaId, categoria, nota });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cancelar.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="mt-6 rounded-lg border border-red-200 p-4 text-sm">
      <h2 className="text-lg font-semibold">Cancelar campaña</h2>
      <p className="mt-1 text-slate-600">Se cierran las donaciones, las evidencias y las liberaciones. Lo no liberado no se devuelve: pasa al Fondo de RS con firmas en el escrow.</p>
      <label className="mt-3 block font-medium">Motivo (se publica)
        <select value={categoria} onChange={(e) => setCategoria(e.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 p-2 font-normal">
          <option value="">Elige un motivo</option>
          {opciones.map((o) => <option key={o.valor} value={o.valor}>{o.etiqueta}</option>)}
        </select>
      </label>
      <label className="mt-3 block font-medium">Nota privada (opcional, solo la ve RS)
        <textarea value={nota} onChange={(e) => setNota(e.target.value)} maxLength={2000} rows={3} className="mt-1 block w-full rounded-lg border border-slate-300 p-2 font-normal" />
      </label>
      <button type="button" onClick={cancelar} disabled={ocupado || !categoria} className="mt-3 rounded-lg bg-red-700 px-4 py-2 font-medium text-white hover:bg-red-800 disabled:opacity-50">
        {ocupado ? "Cancelando…" : "Cancelar campaña"}
      </button>
      {error && <p role="alert" className="mt-2 text-red-700">{error}</p>}
    </section>
  );
}
