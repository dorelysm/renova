"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAvisoCambios } from "@/lib/useAvisoCambios";
import Cancelar from "@/components/Cancelar";

const CAMPO = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2";

export type OpcionNecesidad = { id: string; descripcion: string; disponible: number; valorUnitario: number };

export default function FormularioEspecie({ campanaId, necesidades = [] }: { campanaId: string; necesidades?: OpcionNecesidad[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [sucio, setSucio] = useState(false);
  const [necesidadId, setNecesidadId] = useState("");
  const necesidad = necesidades.find((n) => n.id === necesidadId);
  useAvisoCambios(sucio);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setOcupado(true);
    const f = Object.fromEntries(new FormData(e.currentTarget).entries());
    try {
      const r = await fetch("/api/especie", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...f, campanaId, necesidadId }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setError(j.error ?? "No se pudo registrar."); return; }
      setSucio(false);
      router.push("/donador/especie");
      router.refresh();
    } catch {
      setError("Error de red. Intenta de nuevo.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form onSubmit={enviar} onChange={() => setSucio(true)} className="space-y-4">
      {necesidades.length > 0 && (
        <label className="block text-sm font-medium">¿A qué necesidad de la campaña responde tu donación?
          <select value={necesidadId} onChange={(e) => setNecesidadId(e.target.value)} className={CAMPO}>
            <option value="">Otra donación (no está en la lista)</option>
            {necesidades.map((n) => <option key={n.id} value={n.id} disabled={n.disponible <= 0}>{n.descripcion} — {n.disponible > 0 ? `faltan ${n.disponible}` : "ya cubierto"}</option>)}
          </select>
        </label>
      )}
      <label className="block text-sm font-medium">{necesidad ? "Detalle (opcional)" : "Qué donas"}
        <textarea name="descripcion" required={!necesidad} minLength={necesidad ? undefined : 3} maxLength={500} rows={3} className={CAMPO} placeholder={necesidad ? "Ej. en buen estado, con estuche" : "Ej. 12 tambores de madera en buen estado"} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium">Categoría (opcional)
          <input name="categoria" maxLength={60} className={CAMPO} placeholder="Instrumentos, útiles, transporte…" />
        </label>
        <label className="block text-sm font-medium">Cantidad{necesidad ? ` (máximo ${necesidad.disponible})` : ""}
          <input name="cantidad" type="number" min="1" max={necesidad?.disponible} step="any" defaultValue={1} className={CAMPO} />
        </label>
        {necesidad ? (
          <p className="self-end text-sm text-slate-600">Valor de referencia de la campaña: {Math.round(necesidad.valorUnitario).toLocaleString("es-CO")} COP por unidad. RS lo confirma al validar.</p>
        ) : (
          <label className="block text-sm font-medium">Valor estimado total (COP)
            <input name="valorEstimado" type="number" min="1" step="any" required className={CAMPO} />
          </label>
        )}
        <label className="block text-sm font-medium">Fecha prevista de entrega (opcional)
          <input name="fechaPrevista" type="date" className={CAMPO} />
        </label>
        <label className="block text-sm font-medium">Municipio de entrega
          <input name="municipio" required minLength={2} maxLength={80} className={CAMPO} placeholder="Barranquilla" />
        </label>
        <label className="block text-sm font-medium">Código DANE del municipio (opcional)
          <input name="municipioCodigo" pattern="[0-9]{5}" inputMode="numeric" maxLength={5} className={CAMPO} placeholder="08001" />
        </label>
      </div>
      <p className="text-xs text-slate-500">Indica solo la zona general, sin dirección. El lugar exacto se coordina después con RS y el grupo. El valor es una estimación: RS lo valida y no se suma a los aportes en USDC.</p>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={ocupado} className="rounded-lg bg-emerald-700 px-5 py-2.5 font-medium text-white hover:bg-emerald-800 disabled:opacity-50">Registrar donación en especie</button>
        <Cancelar href={`/campanas/${campanaId}`} sucio={sucio} />
      </div>
    </form>
  );
}
