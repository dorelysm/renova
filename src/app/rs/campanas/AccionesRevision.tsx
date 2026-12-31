"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import AprobarCampana from "@/components/escrow/AprobarCampana";

export default function AccionesRevision({ id, estado }: { id: string; estado: string }) {
  const router = useRouter();
  const [comentario, setComentario] = useState("");
  const [plazo, setPlazo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function accion(nuevo: "rechazada" | "descartada" | "publicada") {
    setError(null);
    setOcupado(true);
    try {
      const r = await fetch("/api/campanas/estado", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, estado: nuevo, comentario, plazo }) });
      const j = await r.json();
      if (!r.ok) { setError(j.error ?? "No se pudo completar la acción."); return; }
      router.push("/rs/campanas");
      router.refresh();
    } catch {
      setError("Error de red. Intenta de nuevo.");
    } finally {
      setOcupado(false);
    }
  }

  if (estado === "aprobada") {
    return (
      <section className="mt-8 space-y-3 rounded-xl border border-slate-200 p-5">
        <h2 className="text-lg font-semibold">Publicar campaña</h2>
        <label className="block"><span className="text-sm font-medium">Plazo de financiación (máximo 180 días)</span>
          <input type="date" className="w-full rounded-lg border border-slate-300 px-3 py-2" value={plazo} onChange={(e) => setPlazo(e.target.value)} /></label>
        <p className="text-xs text-slate-500">La tasa COP/USD quedó congelada al aprobar la campaña; publicarla no la cambia.</p>
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <button disabled={ocupado || !plazo} onClick={() => accion("publicada")} className="rounded-lg bg-emerald-700 px-5 py-2.5 font-medium text-white hover:bg-emerald-800 disabled:opacity-50">Publicar</button>
      </section>
    );
  }

  return (
    <section className="mt-8 space-y-3 rounded-xl border border-slate-200 p-5">
      <h2 className="text-lg font-semibold">Decisión</h2>
      <textarea className="w-full rounded-lg border border-slate-300 px-3 py-2" rows={3} maxLength={2000} value={comentario} onChange={(e) => setComentario(e.target.value)} placeholder="Observaciones (obligatorias para rechazar) o motivo (obligatorio para descartar)" />
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <AprobarCampana campanaId={id} deshabilitado={ocupado} />
        <button disabled={ocupado} onClick={() => accion("rechazada")} className="rounded-lg border border-orange-400 px-5 py-2.5 font-medium text-orange-800 hover:bg-orange-50 disabled:opacity-50">Rechazar con observaciones</button>
        <button disabled={ocupado} onClick={() => accion("descartada")} className="rounded-lg border border-red-400 px-5 py-2.5 font-medium text-red-800 hover:bg-red-50 disabled:opacity-50">Descartar con motivo</button>
      </div>
    </section>
  );
}
