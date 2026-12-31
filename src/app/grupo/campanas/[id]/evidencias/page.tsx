import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { ESTADOS_CAMPANA_EVIDENCIA } from "@/lib/dominio/evidencias";
import { avanceDeCampana, textoParaGrupo } from "@/lib/dominio/ejecucion";
import { urlLectura } from "@/lib/storage";
import { urlTx } from "@/lib/explorer";
import EnlaceExplorer from "@/components/EnlaceExplorer";
import { Badge, cop } from "../../comun";
import CompletarHito from "@/components/escrow/CompletarHito";
import FormularioEvidencia from "./FormularioEvidencia";
import Cargando from "@/components/Cargando";
import { EtapasHito } from "@/components/AvanceHitos";
import { etiquetaHito } from "@/lib/hitos";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ESTADO_HITO: Record<string, string> = { pendiente: "Pendiente", evidencia_enviada: "Evidencia en revisión", aprobado: "Aprobado", liberado: "Liberado" };

async function Contenido({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const u = await requireRole("grupo");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const c = (await db().query(
    "SELECT c.id, c.titulo, c.estado, c.escrow_id FROM campana c JOIN grupo g ON g.id = c.grupo_id WHERE c.id = $1 AND g.usuario_id = $2", [id, u.id],
  )).rows[0];
  if (!c) notFound();
  const escrowActivo = c.estado === "en_ejecucion" && Boolean(c.escrow_id);
  const avance = new Map((await avanceDeCampana(db(), id)).map((h) => [h.id, h]));
  const completados = new Set<string>([...avance.values()].filter((h) => h.completado).map((h) => h.id));
  const habilitada = ESTADOS_CAMPANA_EVIDENCIA.includes(c.estado);
  const hitos = (await db().query("SELECT id, orden, descripcion, monto, estado FROM hito WHERE campana_id = $1 ORDER BY orden", [id])).rows;
  const evs = (await db().query(
    `SELECT e.id, e.hito_id, e.archivo_key, e.descripcion, e.estado, e.motivo_rechazo, e.fecha
       FROM evidencia e JOIN hito h ON h.id = e.hito_id WHERE h.campana_id = $1 ORDER BY e.fecha DESC`, [id],
  )).rows;
  const urls = new Map<string, string>();
  if (habilitada) {
    await Promise.all(evs.map(async (e) => {
      try { urls.set(e.id, await urlLectura(e.archivo_key)); } catch { /* almacenamiento no disponible */ }
    }));
  }

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
      <Link href={`/grupo/campanas/${id}`} className="text-sm text-emerald-700 hover:underline">← Volver a la campaña</Link>
      <div className="mt-2 flex items-center gap-3"><h1 className="text-3xl font-bold">Evidencias: {c.titulo}</h1><Badge estado={c.estado} /></div>
      {!habilitada && <p className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">{c.estado === "cancelada" ? "La campaña está cancelada: ya no recibe evidencias." : "Podrás subir evidencias cuando la campaña esté aprobada."}</p>}
      <ul className="mt-6 space-y-6">
        {hitos.map((h) => {
          const lista = evs.filter((e) => e.hito_id === h.id);
          const puedeSubir = habilitada && (h.estado === "pendiente" || h.estado === "evidencia_enviada");
          const av = avance.get(h.id);
          return (
            <li key={h.id} className="rounded-xl border border-slate-200 p-5">
              <div className="flex items-start justify-between gap-3">
                <div><p className="font-semibold">Hito {h.orden}: {h.descripcion}</p><p className="text-sm text-slate-500">{cop(h.monto)}</p></div>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">{etiquetaHito(c.estado, h.estado, ESTADO_HITO)}</span>
              </div>
              {av && c.estado !== "cancelada" && (
                <>
                  <EtapasHito etapa={av.etapa} />
                  <p className={`mt-3 text-sm ${av.turno === "grupo" ? "font-medium text-amber-900" : "text-slate-600"}`}>{textoParaGrupo(av)}</p>
                  {av.ultimoRechazo && <p className="mt-1 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">Motivo del rechazo: {av.ultimoRechazo}</p>}
                </>
              )}
              {lista.length > 0 && (
                <ul className="mt-4 space-y-3">
                  {lista.map((e) => {
                    const url = urls.get(e.id);
                    const pdf = e.archivo_key.endsWith(".pdf");
                    return (
                      <li key={e.id} className="flex gap-3 text-sm">
                        {url && !pdf ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={url} alt="Evidencia" className="h-20 w-20 rounded-lg border object-cover" />
                        ) : (
                          <div className="flex h-20 w-20 items-center justify-center rounded-lg border bg-slate-50 text-xs text-slate-500">{pdf ? "PDF" : "Sin vista"}</div>
                        )}
                        <div>
                          <p>{e.descripcion}</p>
                          <p className="text-xs text-slate-500">{new Date(e.fecha).toLocaleString("es-CO")} · {e.estado}</p>
                          {e.estado === "rechazada" && e.motivo_rechazo && <p className="text-xs text-red-700">Motivo: {e.motivo_rechazo}</p>}
                          {url && pdf && <a href={url} target="_blank" rel="noopener noreferrer" className="text-xs text-emerald-700 hover:underline">Abrir PDF</a>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              {puedeSubir && <FormularioEvidencia hitoId={h.id} />}
              {escrowActivo && (h.estado === "evidencia_enviada" || h.estado === "aprobado") && lista.length > 0 && !completados.has(h.id) && <CompletarHito hitoId={h.id} />}
              {completados.has(h.id) && h.estado !== "liberado" && <p className="mt-3 text-xs text-slate-500">Hito marcado como completado en el escrow.</p>}
              {h.estado === "liberado" && av?.releaseTx && <p className="mt-3 text-xs text-slate-500">Fondos liberados a tu wallet. <EnlaceExplorer valor={av.releaseTx} href={urlTx(av.releaseTx)} className="text-emerald-700 hover:underline">Ver la transacción</EnlaceExplorer></p>}
            </li>
          );
        })}
      </ul>
    </main>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<Cargando />}><Contenido params={params} /></Suspense>;
}
