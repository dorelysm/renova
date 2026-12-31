import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { urlLectura } from "@/lib/storage";
import { cop } from "@/app/grupo/campanas/comun";
import LiberarHito from "@/components/escrow/LiberarHito";
import { estimarComision, tieneEscrowReal, usdcExacto } from "@/lib/comision";
import AccionesEvidencia from "./AccionesEvidencia";
import Cargando from "@/components/Cargando";

type SP = Promise<{ vista?: string | string[] }>;

/** Lo que se libera en USDC (tasa congelada) y lo que llegaría al grupo; nada si no hay tasa o el escrow es simulado. */
function EstimadoLiberacion({ monto, tasa, escrowId }: { monto: string; tasa: string | null; escrowId: string }) {
  const t = Number(tasa);
  if (!tieneEscrowReal(escrowId) || !(t > 0)) return null;
  const total = Math.round((Number(monto) / t) * 1e7) / 1e7;
  const { comision, neto } = estimarComision(total);
  return <p className="mt-3 text-sm text-slate-700">Se liberan aprox. {usdcExacto(total)}; el grupo recibirá aprox. {usdcExacto(neto)} (comisión aprox. {usdcExacto(comision)}).</p>;
}
const COMPLETADO = "EXISTS (SELECT 1 FROM auditoria a WHERE a.entidad = 'hito' AND a.entidad_id = h.id AND a.accion LIKE 'completar_hito:%')";

async function Contenido({ searchParams }: { searchParams: SP }) {
  await connection();
  await requireRole("rs");
  const sp = await searchParams;
  const raw = Array.isArray(sp.vista) ? sp.vista[0] : sp.vista;
  const vista = raw === "revisar" || raw === "liberar" ? raw : "todas";
  const hitos = (await db().query(
    `SELECT h.id, h.orden, h.descripcion, h.monto, c.id AS campana_id, c.titulo, g.nombre_organizacion, ${COMPLETADO} AS completado
       FROM hito h JOIN campana c ON c.id = h.campana_id JOIN grupo g ON g.id = c.grupo_id
      WHERE h.estado = 'evidencia_enviada' AND c.estado <> 'cancelada' ORDER BY c.titulo, h.orden`,
  )).rows;
  const evs = hitos.length
    ? (await db().query(
        "SELECT id, hito_id, archivo_key, sha256, descripcion, fecha FROM evidencia WHERE estado = 'enviada' AND hito_id = ANY($1::uuid[]) ORDER BY fecha",
        [hitos.map((h) => h.id)],
      )).rows
    : [];
  const porLiberar = (await db().query(
    `SELECT h.id, h.orden, h.descripcion, h.monto, c.id AS campana_id, c.titulo, g.nombre_organizacion, c.tasa_cop_usdc, c.escrow_id, ${COMPLETADO} AS completado
       FROM hito h JOIN campana c ON c.id = h.campana_id JOIN grupo g ON g.id = c.grupo_id
      WHERE h.estado = 'aprobado' AND c.estado = 'en_ejecucion' AND c.escrow_id IS NOT NULL
      ORDER BY c.titulo, h.orden`,
  )).rows;
  const urls = new Map<string, string>();
  await Promise.all(evs.map(async (e) => {
    try { urls.set(e.id, await urlLectura(e.archivo_key)); } catch { /* almacenamiento no disponible */ }
  }));

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
      <h1 className="text-3xl font-bold">Revisión de evidencias</h1>
      <p className="mt-2 text-sm text-slate-600">Verifica que las fotos no muestren rostros identificables de menores ni datos personales antes de aprobar.</p>
      <nav className="mt-4 flex flex-wrap gap-2 text-sm" aria-label="Vista">
        {([["todas", "Todas"], ["revisar", `Por revisar (${hitos.length})`], ["liberar", `Por liberar (${porLiberar.length})`]] as const).map(([v, t]) => (
          <Link key={v} href={`/rs/evidencias?vista=${v}`} className={`rounded-full border px-3 py-1 ${v === vista ? "bg-emerald-700 text-white" : "hover:bg-slate-50"}`}>{t}</Link>
        ))}
      </nav>
      {vista !== "liberar" && hitos.length === 0 && <p className="mt-6 text-slate-600">No hay evidencias pendientes de revisión.</p>}
      <ul className="mt-6 space-y-6">
        {(vista === "liberar" ? [] : hitos).map((h) => {
          const vistas = evs.filter((e) => e.hito_id === h.id);
          return (
          <li key={h.id} className="rounded-xl border border-slate-200 p-5">
            <p className="font-semibold">{h.titulo} · Hito {h.orden}: {h.descripcion}</p>
            <p className="text-sm text-slate-500">{h.nombre_organizacion} · {cop(h.monto)} · <Link href={`/rs/campanas/${h.campana_id}`} className="text-emerald-700 underline">Ver la campaña</Link></p>
            <p className="mt-1 text-xs text-slate-600">{h.completado ? "El grupo ya marcó el hito como completado en el escrow." : "El grupo aún no marcó el hito como completado: puedes aprobar la evidencia y lo marcará después; los fondos solo se liberan con esa firma."}</p>
            <ul className="mt-4 space-y-3">
              {vistas.map((e) => {
                const url = urls.get(e.id);
                const pdf = e.archivo_key.endsWith(".pdf");
                return (
                  <li key={e.id} className="flex gap-3 text-sm">
                    {url && !pdf ? (
                      <a href={url} target="_blank" rel="noopener noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={url} alt="Evidencia" className="h-24 w-24 rounded-lg border object-cover" />
                      </a>
                    ) : (
                      <div className="flex h-24 w-24 items-center justify-center rounded-lg border bg-slate-50 text-xs text-slate-500">{pdf ? "PDF" : "Sin vista"}</div>
                    )}
                    <div>
                      <p>{e.descripcion}</p>
                      <p className="text-xs text-slate-500">{new Date(e.fecha).toLocaleString("es-CO")}</p>
                      <p className="break-all text-xs text-slate-600">SHA-256: {e.sha256}</p>
                      {url && <a href={url} target="_blank" rel="noopener noreferrer" className="text-xs text-emerald-700 hover:underline">Abrir archivo</a>}
                    </div>
                  </li>
                );
              })}
            </ul>
            <AccionesEvidencia hitoId={h.id} evidenciaIds={vistas.map((e) => e.id)} sinVista={vistas.some((e) => !urls.has(e.id))} />
          </li>
          );
        })}
      </ul>
      {vista !== "revisar" && porLiberar.length > 0 && (
        <section className="mt-10">
          <h2 className="text-2xl font-bold">Hitos aprobados: liberar fondos</h2>
          <p className="mt-2 text-sm text-slate-600">Solo se liberan los hitos que el grupo ya marcó como completados en el escrow. Se piden dos firmas en tu wallet.</p>
          <ul className="mt-4 space-y-4">
            {porLiberar.map((h) => (
              <li key={h.id} className="rounded-xl border border-slate-200 p-5">
                <p className="font-semibold">{h.titulo} · Hito {h.orden}: {h.descripcion}</p>
                <p className="text-sm text-slate-500">{h.nombre_organizacion} · {cop(h.monto)} · <Link href={`/rs/campanas/${h.campana_id}`} className="text-emerald-700 underline">Ver la campaña</Link></p>
                <EstimadoLiberacion monto={h.monto} tasa={h.tasa_cop_usdc} escrowId={h.escrow_id} />
                {h.completado ? <LiberarHito hitoId={h.id} /> : <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Esperando que el grupo marque el hito como completado en el escrow.</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return <Suspense fallback={<Cargando />}><Contenido searchParams={searchParams} /></Suspense>;
}
