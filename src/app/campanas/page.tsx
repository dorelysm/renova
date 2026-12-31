import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { listarCampanasPublicas, montoFondeado, type Ejecutor } from "@/lib/dominio/campanas";
import { copConUsdc, pesos } from "@/lib/formato";
import { necesidadesDeCampana, resumenMeta } from "@/lib/dominio/necesidades";
import Cargando from "@/components/Cargando";
import Portada from "@/components/Portada";
import Etiquetas from "@/components/Etiquetas";

async function Contenido() {
  await connection();
  const rows = await listarCampanasPublicas(db() as unknown as Ejecutor);
  const fondeos = await Promise.all(rows.map((c) => montoFondeado(db() as unknown as Ejecutor, c.id)));
  const metas = await Promise.all(rows.map(async (c, i) => resumenMeta(Number(c.presupuesto), fondeos[i], await necesidadesDeCampana(db(), c.id))));
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-12">
      <h1 className="text-3xl font-bold">Campañas</h1>
      <p className="mt-2 text-slate-600">Campañas publicadas por organizaciones con Sello Renova.</p>
      {rows.length === 0 && <p className="mt-8 text-slate-600">Aún no hay campañas publicadas.</p>}
      <ul className="mt-8 grid gap-4 sm:grid-cols-2">
        {rows.map((c, i) => {
          const m = metas[i];
          const pct = m.porcentaje;
          return (
            <li key={c.id}>
              <Link href={`/campanas/${c.id}`} className="block overflow-hidden rounded-2xl border border-emerald-100 bg-white shadow-sm transition hover:border-emerald-500 hover:shadow-md">
                <Portada id={c.portada_id} nombre={c.titulo} className="aspect-[16/9] w-full" />
                <div className="p-5">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-lg font-semibold">{c.titulo}</h2>
                  {c.estado === "en_ejecucion" && <span className="shrink-0 whitespace-nowrap rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-medium text-indigo-800">En ejecución</span>}
                  {c.estado === "publicada" && <span className="shrink-0 whitespace-nowrap rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">Recibe donaciones</span>}
                </div>
                <p className="text-sm text-slate-600">{c.nombre_organizacion}</p>
                <Etiquetas linea={c.linea_tematica} ods={c.ods} />
                <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                  <dt className="text-slate-600">Meta (personas o unidades)</dt><dd>{Number(c.meta).toLocaleString("es-CO")}</dd>
                  <dt className="text-slate-600">Presupuesto</dt><dd>{copConUsdc(c.presupuesto, c.tasa_cop_usdc)}</dd>
                  {c.plazo_financiacion && <><dt className="text-slate-600">Plazo</dt><dd>{new Date(c.plazo_financiacion).toLocaleDateString("es-CO")}</dd></>}
                </dl>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full bg-emerald-600" style={{ width: `${pct}%` }} />
                </div>
                <p className="mt-1 text-sm text-slate-600">{m.especieMeta > 0 ? `${pesos(m.cubierto)} de ${pesos(m.metaTotal)}` : `${copConUsdc(m.cubierto, c.tasa_cop_usdc)} de ${copConUsdc(m.metaTotal, c.tasa_cop_usdc)}`} ({pct}%){m.especieMeta > 0 ? " · incluye especie" : ""}</p>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </main>
  );
}

export default function Page() {
  return <Suspense fallback={<Cargando />}><Contenido /></Suspense>;
}
