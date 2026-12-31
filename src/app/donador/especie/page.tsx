import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { ETIQUETA_ESPECIE, evidenciaRecepcion, listarEspecie, movimientos } from "@/lib/dominio/especie";
import { urlLectura } from "@/lib/storage";
import LineaTiempo from "@/components/especie/LineaTiempo";
import AccionEspecie from "@/components/especie/AccionEspecie";
import CancelarEspecie from "./AccionDonador";
import Cargando from "@/components/Cargando";

async function Contenido() {
  await connection();
  const u = await requireRole("donador");
  const lista = await listarEspecie(db(), { donadorUsuarioId: u.id });
  const tiempos = new Map(await Promise.all(lista.map(async (d) => [d.id, await movimientos(db(), d.id, { detalleDe: u.id })] as const)));
  // La evidencia de recepción solo se enseña al donador cuando RS ya aceptó la entrega.
  const fotos = new Map<string, string>();
  for (const d of lista.filter((x) => x.estado === "entregada" || x.estado === "en_uso")) {
    const ev = await evidenciaRecepcion(db(), d.id);
    if (ev) { try { fotos.set(d.id, await urlLectura(ev.key)); } catch { /* almacenamiento no disponible */ } }
  }
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
      <h1 className="text-3xl font-bold">Mis donaciones en especie</h1>
      <p className="mt-2 text-sm text-slate-600">Para registrar una nueva, entra a una campaña publicada y elige &ldquo;Donar en especie&rdquo;.</p>
      {lista.length === 0 && <p className="mt-6 text-slate-600">Aún no has registrado donaciones en especie.</p>}
      <ul className="mt-6 space-y-4">
        {lista.map((d) => (
          <li key={d.id} className="rounded-xl border border-slate-200 p-5">
            <p className="font-semibold">{d.descripcion}</p>
            <p className="text-sm text-slate-600">{d.campanaTitulo} · {d.municipio ?? "—"}</p>
            <p className="mt-1 text-sm">
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium">{ETIQUETA_ESPECIE[d.estado]}</span>{" "}
              Valor estimado: {d.valorEstimado?.toLocaleString("es-CO")} COP
              {d.valorValidado != null && <> · validado por RS: {d.valorValidado.toLocaleString("es-CO")} COP</>}
            </p>
            {d.motivo && <p className="mt-1 text-sm text-slate-600">Motivo: {d.motivo}</p>}
            {fotos.get(d.id) && <a href={fotos.get(d.id)} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm text-emerald-700 underline">Ver la evidencia de la entrega (aprobada por RS)</a>}
            {(d.estado === "entregada" || d.estado === "en_uso") && <Link href={`/donador/especie/${d.id}/constancia`} className="mt-2 inline-block text-sm text-emerald-700 underline">Constancia (imprimir o guardar como PDF)</Link>}
            <LineaTiempo movimientos={tiempos.get(d.id) ?? []} />
            {d.estado === "validada" && <div className="mt-3"><AccionEspecie id={d.id} estado="en_transito" etiqueta="Registrar que ya va en camino" campos={["zona", "detalle"]} /></div>}
            {(d.estado === "registrada" || d.estado === "validada" || d.estado === "en_transito") && <div className="mt-3"><CancelarEspecie id={d.id} /></div>}
          </li>
        ))}
      </ul>
      <Link href="/campanas" className="mt-6 inline-block text-sm text-emerald-700 underline">Ver campañas publicadas</Link>
    </main>
  );
}

export default function Page() {
  return <Suspense fallback={<Cargando />}><Contenido /></Suspense>;
}
