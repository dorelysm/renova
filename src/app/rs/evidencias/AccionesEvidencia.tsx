"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function AccionesEvidencia({ hitoId, evidenciaIds, sinVista }: { hitoId: string; evidenciaIds: string[]; sinVista: boolean }) {
  const router = useRouter();
  const [comentario, setComentario] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function accion(decision: "aprobar" | "rechazar") {
    setError(null);
    if (decision === "rechazar" && !comentario.trim()) { setError("El motivo del rechazo es obligatorio."); return; }
    setOcupado(true);
    try {
      const r = await fetch("/api/evidencias/revisar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ hitoId, decision, comentario, evidenciaIds }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setError(j.error ?? "No se pudo completar la acción."); return; }
      router.refresh();
    } catch {
      setError("Error de red. Intenta de nuevo.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="mt-4 space-y-3">
      <textarea className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" rows={2} maxLength={2000} value={comentario} onChange={(e) => setComentario(e.target.value)} placeholder="Motivo (obligatorio para rechazar)" />
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {sinVista && <p className="text-sm text-amber-900">No se puede aprobar: hay archivos que no se pudieron abrir. Recarga la página.</p>}
      <div className="flex gap-3">
        <button disabled={ocupado || sinVista} onClick={() => accion("aprobar")} className="rounded-lg bg-emerald-700 px-5 py-2 font-medium text-white hover:bg-emerald-800 disabled:opacity-50">Aprobar</button>
        <button disabled={ocupado} onClick={() => accion("rechazar")} className="rounded-lg border border-red-400 px-5 py-2 font-medium text-red-800 hover:bg-red-50 disabled:opacity-50">Rechazar</button>
      </div>
    </div>
  );
}
