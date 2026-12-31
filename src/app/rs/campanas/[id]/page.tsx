import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { avanceDeCampana } from "@/lib/dominio/ejecucion";
import { imagenIncrustada } from "@/lib/dominio/imagenes";
import { Badge, cop } from "@/app/grupo/campanas/comun";
import AccionesRevision from "../AccionesRevision";
import Cargando from "@/components/Cargando";
import AvanceHitos from "@/components/AvanceHitos";
import PanelTraslado from "@/components/escrow/PanelTraslado";
import { categoriasDisponibles, etiquetaCancelacion, ETIQUETA_CANCELACION } from "@/lib/dominio/cancelacion";
import FormularioCancelacion from "../FormularioCancelacion";
import { HITO_NO_EJECUTADO, noSeEjecutara } from "@/lib/hitos";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Contenido({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const u = await requireRole("rs");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const c = (await db().query("SELECT c.*, g.nombre_organizacion FROM campana c JOIN grupo g ON g.id = c.grupo_id WHERE c.id = $1", [id])).rows[0];
  if (!c) notFound();
  const cancelacion = (await db().query("SELECT categoria, nota FROM cancelacion WHERE campana_id=$1", [id])).rows[0];
  const categorias = categoriasDisponibles(c.estado, c.plazo_financiacion);
  const portada = await imagenIncrustada(db(), c.portada_id); // solo tras requireRole("rs")
  const ent = (await db().query("SELECT descripcion FROM entregable WHERE campana_id=$1 ORDER BY id", [id])).rows;
  const hit = (await db().query("SELECT orden, descripcion, monto, estado FROM hito WHERE campana_id=$1 ORDER BY orden", [id])).rows;
  const nec = (await db().query("SELECT descripcion, cantidad, valor_unitario FROM necesidad_especie WHERE campana_id=$1 ORDER BY orden", [id])).rows;
  const avance = c.estado === "en_ejecucion" || c.estado === "completada" ? await avanceDeCampana(db(), id) : [];
  const hist = (await db().query("SELECT estado_anterior, estado_nuevo, comentario, fecha FROM historial_estado WHERE campana_id=$1 ORDER BY fecha DESC", [id])).rows;
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
      <Link href="/rs/campanas" className="text-sm text-emerald-700 underline">← Volver a la lista</Link>
      <div className="mt-2 flex items-center gap-3"><h1 className="text-3xl font-bold">{c.titulo}</h1><Badge estado={c.estado} /></div>
      <p className="mt-1 text-slate-600">{c.nombre_organizacion}</p>
      {cancelacion && (
        <section className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-950">
          <p className="font-semibold">Cancelada: {etiquetaCancelacion(cancelacion.categoria)}.</p>
          {cancelacion.nota && <p className="mt-1 whitespace-pre-wrap">Nota privada: {cancelacion.nota}</p>}
          <p className="mt-1"><Link href={`/campanas/${id}/transparencia`} className="underline">Ver traslados y montos en la página pública</Link></p>
        </section>
      )}
      {c.estado === "cancelada" && (
        // Consulta la red: con su propio Suspense no frena el resto de la página.
        <Suspense fallback={<p className="mt-4 text-sm text-slate-600">Consultando el escrow…</p>}>
          <PanelTraslado campanaId={id} usuario={u} />
        </Suspense>
      )}
      {portada ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={portada} alt={`Portada de ${c.titulo}`} className="mt-4 aspect-[16/9] w-full rounded-xl object-cover" />
      ) : (
        <p className="mt-4 text-sm text-slate-600">Esta campaña no tiene portada.</p>
      )}
      <p className="mt-4 whitespace-pre-wrap">{c.descripcion}</p>
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-slate-600">Meta (personas o unidades)</dt><dd>{Number(c.meta).toLocaleString("es-CO")}</dd>
        <dt className="text-slate-600">Presupuesto</dt><dd>{cop(c.presupuesto)}</dd>
      </dl>
      <h2 className="mt-6 text-lg font-semibold">Entregables</h2>
      <ul className="list-disc pl-5 text-sm">{ent.map((e, i) => <li key={i}>{e.descripcion}</li>)}</ul>
      <h2 className="mt-6 text-lg font-semibold">Hitos</h2>
      <ol className="list-decimal pl-5 text-sm">{hit.map((h) => <li key={h.orden}>{h.descripcion}: {cop(h.monto)}{noSeEjecutara(c.estado, h.estado) && ` · ${HITO_NO_EJECUTADO}`}</li>)}</ol>
      {avance.length > 0 && (
        <>
          <AvanceHitos hitos={avance} rol="rs" />
          <p className="mt-3 text-sm"><Link href="/rs/evidencias" className="text-emerald-700 underline">Ir a revisar evidencias y liberar fondos</Link></p>
        </>
      )}
      {nec.length > 0 && (
        <>
          <h2 className="mt-6 text-lg font-semibold">Necesidades en especie</h2>
          <ul className="list-disc pl-5 text-sm">{nec.map((n, i) => <li key={i}>{n.descripcion}: {Number(n.cantidad).toLocaleString("es-CO")} × {cop(n.valor_unitario)} = {cop(Number(n.cantidad) * Number(n.valor_unitario))}</li>)}</ul>
        </>
      )}
      {(c.estado === "en_revision" || c.estado === "corregida" || c.estado === "aprobada") && <AccionesRevision id={id} estado={c.estado} />}
      {categorias.length > 0 && <FormularioCancelacion campanaId={id} opciones={categorias.map((valor) => ({ valor, etiqueta: ETIQUETA_CANCELACION[valor] }))} />}
      <h2 className="mt-6 text-lg font-semibold">Historial</h2>
      <ul className="space-y-1 text-sm text-slate-600">
        {hist.map((h, i) => <li key={i}>{new Date(h.fecha).toLocaleString("es-CO")}: {h.estado_anterior ?? "—"} → {h.estado_nuevo}{h.comentario ? ` (${h.comentario})` : ""}</li>)}
      </ul>
    </main>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<Cargando />}><Contenido params={params} /></Suspense>;
}
