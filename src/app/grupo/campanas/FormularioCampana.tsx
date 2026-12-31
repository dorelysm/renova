"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { pesos } from "@/lib/formato";
import { LINEAS_TEMATICAS, ODS_FUNDACION } from "@/lib/dominio/campanas";
import { useAvisoCambios } from "@/lib/useAvisoCambios";
import Cancelar from "@/components/Cancelar";

type Inicial = { id?: string; titulo: string; descripcion: string; meta: string; presupuesto: string; lineaTematica: string; ods: string[]; entregables: string[]; hitos: { descripcion: string; monto: string }[]; necesidades: { descripcion: string; cantidad: string; valorUnitario: string }[] };
const cop = pesos;

export default function FormularioCampana({ inicial, soloLectura, reenvio, notasHitos }: { inicial: Inicial; soloLectura: boolean; reenvio?: boolean; notasHitos?: (string | null)[] }) {
  const router = useRouter();
  const [f, setF] = useState<Inicial>(inicial);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [guardado, setGuardado] = useState(false);
  const sucio = !soloLectura && !guardado && JSON.stringify(f) !== JSON.stringify(inicial);
  useAvisoCambios(sucio);
  const suma = f.hitos.reduce((a, h) => a + (Number(h.monto) || 0), 0);
  const pres = Number(f.presupuesto) || 0;
  const dif = pres - suma;
  const totalEspecie = f.necesidades.reduce((a, n) => a + (Number(n.cantidad) || 0) * (Number(n.valorUnitario) || 0), 0);

  async function enviar(enviarRev: boolean) {
    setError(null);
    setOcupado(true);
    try {
      const r = await fetch("/api/campanas/guardar", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: f.id,
          enviar: enviarRev,
          datos: {
            titulo: f.titulo, descripcion: f.descripcion, meta: Number(f.meta), presupuesto: Number(f.presupuesto),
            lineaTematica: f.lineaTematica || null, ods: f.ods, entregables: f.entregables, hitos: f.hitos.map((h) => ({ descripcion: h.descripcion, monto: Number(h.monto) })),
            necesidades: f.necesidades.map((n) => ({ descripcion: n.descripcion, cantidad: Number(n.cantidad), valorUnitario: Number(n.valorUnitario) })),
          },
        }),
      });
      const j = await r.json();
      if (!r.ok) {
        // Si el borrador ya se guardó, el siguiente intento lo actualiza en vez de crear otro.
        if (j.id) setF((p) => ({ ...p, id: j.id }));
        setError((j.error ?? "No se pudo guardar.") + (j.id ? " El borrador quedó guardado." : ""));
        return;
      }
      setGuardado(true);
      router.push("/grupo/campanas");
      router.refresh();
    } catch {
      setError("Error de red. Intenta de nuevo.");
    } finally {
      setOcupado(false);
    }
  }

  const campo = "w-full rounded-lg border border-slate-300 px-3 py-2 disabled:bg-slate-50";
  return (
    <form onSubmit={(e) => e.preventDefault()} className="mt-6 space-y-5">
      <label className="block"><span className="text-sm font-medium">Título</span>
        <input className={campo} disabled={soloLectura} maxLength={200} value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} /></label>
      <label className="block"><span className="text-sm font-medium">Descripción</span>
        <textarea className={campo} rows={4} disabled={soloLectura} maxLength={5000} value={f.descripcion} onChange={(e) => setF({ ...f, descripcion: e.target.value })} /></label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block"><span className="text-sm font-medium">Meta (unidades o personas beneficiadas)</span>
          <input type="number" min={1} className={campo} disabled={soloLectura} value={f.meta} onChange={(e) => setF({ ...f, meta: e.target.value })} /></label>
        <label className="block"><span className="text-sm font-medium">Presupuesto total (COP)</span>
          <input type="number" min={1} className={campo} disabled={soloLectura} value={f.presupuesto} onChange={(e) => setF({ ...f, presupuesto: e.target.value })} /></label>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block"><span className="text-sm font-medium">Línea temática (opcional)</span>
          <select className={campo} disabled={soloLectura} value={f.lineaTematica} onChange={(e) => setF({ ...f, lineaTematica: e.target.value })}>
            <option value="">Sin clasificar</option>
            {LINEAS_TEMATICAS.map((l) => <option key={l} value={l}>{l}</option>)}
          </select></label>
        <fieldset>
          <legend className="text-sm font-medium">Objetivos de Desarrollo Sostenible (opcional)</legend>
          <div className="mt-1 space-y-1">
            {ODS_FUNDACION.map((o) => (
              <label key={o.numero} className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" disabled={soloLectura} checked={f.ods.includes(o.numero)}
                  onChange={(e) => setF({ ...f, ods: e.target.checked ? [...f.ods, o.numero] : f.ods.filter((x) => x !== o.numero) })} />
                <span>ODS {o.numero}: {o.nombre}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Entregables</legend>
        {f.entregables.map((d, i) => (
          <div key={i} className="flex gap-2">
            <input className={campo} disabled={soloLectura} maxLength={500} value={d} placeholder="Ej. Informe final con fotos" onChange={(e) => setF({ ...f, entregables: f.entregables.map((x, k) => (k === i ? e.target.value : x)) })} />
            {!soloLectura && <button type="button" className="rounded-lg border px-3 text-red-700" onClick={() => setF({ ...f, entregables: f.entregables.filter((_, k) => k !== i) })}>Quitar</button>}
          </div>
        ))}
        {!soloLectura && <button type="button" className="text-sm text-emerald-700 underline" onClick={() => setF({ ...f, entregables: [...f.entregables, ""] })}>+ Agregar entregable</button>}
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Hitos de pago</legend>
        <p className="text-xs text-slate-500">La suma de los hitos debe ser igual al presupuesto. Ejemplo: {cop(500000)} + {cop(250000)} + {cop(250000)} = {cop(1000000)}.</p>
        {f.hitos.map((h, i) => (
          <div key={i} className="flex gap-2">
            <input className={campo} disabled={soloLectura} maxLength={500} value={h.descripcion} placeholder={`Hito ${i + 1}: descripción`} onChange={(e) => setF({ ...f, hitos: f.hitos.map((x, k) => (k === i ? { ...x, descripcion: e.target.value } : x)) })} />
            <input type="number" min={1} className={`${campo} w-40`} disabled={soloLectura} value={h.monto} placeholder="Monto" onChange={(e) => setF({ ...f, hitos: f.hitos.map((x, k) => (k === i ? { ...x, monto: e.target.value } : x)) })} />
            {!soloLectura && <button type="button" className="rounded-lg border px-3 text-red-700" onClick={() => setF({ ...f, hitos: f.hitos.filter((_, k) => k !== i) })}>Quitar</button>}
            {notasHitos?.[i] && <span className="shrink-0 self-center rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{notasHitos[i]}</span>}
          </div>
        ))}
        {!soloLectura && <button type="button" className="text-sm text-emerald-700 underline" onClick={() => setF({ ...f, hitos: [...f.hitos, { descripcion: "", monto: "" }] })}>+ Agregar hito</button>}
        <p className={`text-sm font-medium ${dif === 0 && pres > 0 ? "text-emerald-700" : "text-amber-700"}`}>
          Suma de hitos: {cop(suma)} de {cop(pres)}
          {pres > 0 && dif !== 0 && (dif > 0 ? ` (faltan ${cop(dif)})` : ` (sobran ${cop(-dif)})`)}
        </p>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Necesidades en especie (opcional)</legend>
        <p className="text-xs text-slate-500">
          Lo que esperas recibir como donación y no como dinero: por ejemplo 12 palas a {cop(30000)} cada una. Cuando un donador entregue algo y RS lo valide, se descuenta de lo que falta.
          En el presupuesto en dinero y en los hitos pon solo lo que no esperas recibir en especie.
        </p>
        {f.necesidades.map((n, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[1fr_7rem_11rem_auto]">
            <input className={campo} disabled={soloLectura} maxLength={200} value={n.descripcion} placeholder="Ej. Palas" aria-label={`Necesidad en especie ${i + 1}: descripción`} onChange={(e) => setF({ ...f, necesidades: f.necesidades.map((x, k) => (k === i ? { ...x, descripcion: e.target.value } : x)) })} />
            <input type="number" min={1} step="any" className={campo} disabled={soloLectura} value={n.cantidad} placeholder="Cantidad" aria-label={`Necesidad en especie ${i + 1}: cantidad`} onChange={(e) => setF({ ...f, necesidades: f.necesidades.map((x, k) => (k === i ? { ...x, cantidad: e.target.value } : x)) })} />
            <input type="number" min={1} step="any" className={campo} disabled={soloLectura} value={n.valorUnitario} placeholder="Valor unitario (COP)" aria-label={`Necesidad en especie ${i + 1}: valor unitario en COP`} onChange={(e) => setF({ ...f, necesidades: f.necesidades.map((x, k) => (k === i ? { ...x, valorUnitario: e.target.value } : x)) })} />
            {!soloLectura && <button type="button" className="rounded-lg border px-3 text-red-700" onClick={() => setF({ ...f, necesidades: f.necesidades.filter((_, k) => k !== i) })}>Quitar</button>}
          </div>
        ))}
        {!soloLectura && <button type="button" className="text-sm text-emerald-700 underline" onClick={() => setF({ ...f, necesidades: [...f.necesidades, { descripcion: "", cantidad: "", valorUnitario: "" }] })}>+ Agregar necesidad en especie</button>}
        {totalEspecie > 0 && <p className="text-sm font-medium text-slate-700">Valor total en especie: {cop(totalEspecie)}. Meta total de la campaña: {cop(pres + totalEspecie)} ({cop(pres)} en dinero y {cop(totalEspecie)} en especie).</p>}
      </fieldset>

      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {!soloLectura && (
        <div className="flex flex-wrap gap-3">
          <button type="button" disabled={ocupado} onClick={() => enviar(false)} className="rounded-lg border border-slate-300 px-5 py-2.5 font-medium hover:bg-slate-50 disabled:opacity-50">Guardar borrador</button>
          <button type="button" disabled={ocupado} onClick={() => enviar(true)} className="rounded-lg bg-emerald-700 px-5 py-2.5 font-medium text-white hover:bg-emerald-800 disabled:opacity-50">{reenvio ? "Reenviar corregida" : "Subir y enviar a revisión"}</button>
          <Cancelar href="/grupo/campanas" sucio={sucio} />
        </div>
      )}
    </form>
  );
}
