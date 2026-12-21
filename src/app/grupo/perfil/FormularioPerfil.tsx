"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAvisoCambios } from "@/lib/useAvisoCambios";
import Cancelar from "@/components/Cancelar";

export default function FormularioPerfil({ motivo, actividades }: { motivo: string; actividades: string }) {
  const router = useRouter();
  const [m, setM] = useState(motivo);
  const [a, setA] = useState(actividades);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState(false);
  const [base, setBase] = useState({ m: motivo, a: actividades });
  const sucio = m !== base.m || a !== base.a;
  useAvisoCambios(sucio);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setOk(false); setOcupado(true);
    const res = await fetch("/api/grupo/perfil", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ motivo: m, actividades: a }) });
    const j = await res.json().catch(() => ({}));
    setOcupado(false);
    if (!res.ok) return setError(j.error ?? "No se pudo guardar.");
    setOk(true);
    setBase({ m, a });
    router.refresh();
  }

  const campo = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2";
  return (
    <form onSubmit={guardar} className="space-y-4">
      <label className="block text-sm font-medium">
        ¿Por qué hacen lo que hacen?
        <textarea value={m} onChange={(e) => setM(e.target.value)} maxLength={600} rows={4} className={campo} placeholder="Cuenta en pocas palabras qué los motiva." />
        <span className="text-xs font-normal text-slate-600">{m.length}/600</span>
      </label>
      <label className="block text-sm font-medium">
        ¿Qué hacen?
        <textarea value={a} onChange={(e) => setA(e.target.value)} maxLength={800} rows={5} className={campo} placeholder="Actividades, a quién llegan, dónde." />
        <span className="text-xs font-normal text-slate-600">{a.length}/800</span>
      </label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {ok && <p role="status" className="text-sm text-emerald-700">Perfil guardado.</p>}
      <button type="submit" disabled={ocupado} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50">
        {ocupado ? "Guardando…" : "Guardar perfil"}
      </button>
      <Cancelar href="/grupo" sucio={sucio} etiqueta="Volver al panel" />
    </form>
  );
}
