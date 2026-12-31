import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { montoFondeado, type Ejecutor } from "@/lib/dominio/campanas";
import { copConUsdc, pesos } from "@/lib/formato";
import { necesidadesDeCampana, resumenMeta } from "@/lib/dominio/necesidades";
import Cargando from "@/components/Cargando";
import Portada from "@/components/Portada";
import Etiquetas from "@/components/Etiquetas";
import AvisoCancelacion from "@/components/AvisoCancelacion";
import { transparenciaCampana } from "@/lib/dominio/transparencia";
import { HITO_NO_EJECUTADO, noSeEjecutara } from "@/lib/hitos";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Contenido({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  // Sin datos de contacto: solo nombre de la organización y su wallet pública (para verificar el sello).
  const c = (await db().query(
    `SELECT c.id, c.titulo, c.descripcion, c.estado, c.meta, c.presupuesto, c.plazo_financiacion, c.tasa_cop_usdc, c.portada_id, c.linea_tematica, c.ods,
            g.id AS grupo_id, g.nombre_organizacion, g.estado_habilitacion, g.foto_id, u.wallet
     FROM campana c JOIN grupo g ON g.id = c.grupo_id JOIN usuario u ON u.id = g.usuario_id
     WHERE c.id = $1 AND (c.estado IN ('publicada','en_ejecucion','completada')
       OR (c.estado = 'cancelada' AND EXISTS (SELECT 1 FROM cancelacion x WHERE x.campana_id = c.id)))`, [id],
  )).rows[0];
  if (!c) notFound();
  const cancelada = c.estado === "cancelada" ? await transparenciaCampana(db(), id) : null;
  const ent = (await db().query("SELECT descripcion FROM entregable WHERE campana_id=$1 ORDER BY id", [id])).rows;
  const hit = (await db().query("SELECT orden, descripcion, monto, estado FROM hito WHERE campana_id=$1 ORDER BY orden", [id])).rows;
  const fondeado = await montoFondeado(db() as unknown as Ejecutor, id);
  const sesion = await getSession();
  const nec = await necesidadesDeCampana(db(), id);
  const meta = resumenMeta(Number(c.presupuesto), fondeado, nec);
  const pct = meta.porcentaje;
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
      <Link href="/campanas" className="hidden text-sm text-emerald-700 underline sm:inline">← Todas las campañas</Link>
      {c.portada_id && <Portada id={c.portada_id} nombre={c.titulo} className="mt-3 aspect-[16/9] w-full rounded-xl" />}
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <h1 className="text-3xl font-bold">{c.titulo}</h1>
        {c.estado === "en_ejecucion" && <span className="shrink-0 whitespace-nowrap rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-medium text-indigo-800">En ejecución</span>}
        {c.estado === "cancelada" && <span className="shrink-0 whitespace-nowrap rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-800">Cancelada</span>}
      </div>
      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-slate-600">
        {c.foto_id && <Portada id={c.foto_id} nombre={c.nombre_organizacion} className="h-7 w-7 rounded-full" />}
        <Link href={`/organizaciones/${c.grupo_id}`} className="underline">{c.nombre_organizacion}</Link>
        {c.estado_habilitacion === "habilitado" && <> · <Link href={`/verificar?wallet=${encodeURIComponent(c.wallet)}`} className="text-emerald-700 underline">Verificar Sello Renova</Link></>}
      </p>
      <Etiquetas linea={c.linea_tematica} ods={c.ods} />
      {cancelada && <AvisoCancelacion t={cancelada} />}
      <nav aria-label="En esta página" className="mt-4 flex flex-wrap gap-2 text-sm">
        {[["#avance", "Avance"], ["#entregables", "Entregables"], ...(nec.length ? [["#especie", "En especie"]] : []), ["#hitos", "Hitos"]].map(([h, t]) => (
          <a key={h} href={h} className="rounded-full border border-emerald-200 px-3 py-1 text-emerald-800 hover:bg-emerald-50">{t}</a>
        ))}
        <Link href={`/campanas/${c.id}/transparencia`} className="rounded-full border border-emerald-200 px-3 py-1 text-emerald-800 hover:bg-emerald-50">Transparencia →</Link>
        <Link href={`/organizaciones/${c.grupo_id}`} className="rounded-full border border-emerald-200 px-3 py-1 text-emerald-800 hover:bg-emerald-50">Conoce a la organización →</Link>
      </nav>
      <p className="mt-4 whitespace-pre-wrap">{c.descripcion}</p>
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-slate-600">Meta (personas o unidades)</dt><dd>{Number(c.meta).toLocaleString("es-CO")}</dd>
        <dt className="text-slate-600">Presupuesto</dt><dd>{copConUsdc(c.presupuesto, c.tasa_cop_usdc)}</dd>
        {c.plazo_financiacion && <><dt className="text-slate-600">Plazo de financiación</dt><dd>{new Date(c.plazo_financiacion).toLocaleDateString("es-CO")}</dd></>}
      </dl>
      <div id="avance" className="mt-4 scroll-mt-4 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full bg-emerald-600" style={{ width: `${pct}%` }} />
      </div>
      {nec.length === 0 ? (
        <p className="mt-1 text-sm text-slate-600">{copConUsdc(fondeado, c.tasa_cop_usdc)} de {copConUsdc(c.presupuesto, c.tasa_cop_usdc)} ({pct}%)</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-slate-600">{pesos(meta.cubierto)} de {pesos(meta.metaTotal)} ({pct}%) entre dinero y especie.{!cancelada && ` Faltan ${pesos(meta.falta)}.`}</p>
          <ul className="mt-1 list-disc pl-5 text-sm text-slate-600">
            <li>En dinero: {copConUsdc(meta.dineroFondeado, c.tasa_cop_usdc)} de {copConUsdc(meta.dineroMeta, c.tasa_cop_usdc)}.{!cancelada && ` Faltan ${copConUsdc(meta.dineroFalta, c.tasa_cop_usdc)}.`}</li>
            <li>En especie: {pesos(meta.especieCubierta)} de {pesos(meta.especieMeta)}.{!cancelada && ` Faltan ${pesos(meta.especieFalta)}.`}</li>
          </ul>
        </>
      )}
      <h2 id="entregables" className="mt-6 scroll-mt-4 text-lg font-semibold">Entregables</h2>
      <ul className="list-disc pl-5 text-sm">{ent.map((e, i) => <li key={i}>{e.descripcion}</li>)}</ul>
      {nec.length > 0 && (
        <>
          <h2 id="especie" className="mt-6 scroll-mt-4 text-lg font-semibold">Necesidades en especie</h2>
          <p className="text-sm text-slate-600">Lo que la organización espera recibir como donación. Cuando RS valida una entrega, se descuenta de lo que falta.</p>
          <ul className="mt-2 space-y-3 text-sm">
            {nec.map((n) => {
              const p = Math.min(100, Math.round((n.cubierta / n.cantidad) * 100));
              return (
                <li key={n.id}>
                  <p><span className="font-medium">{n.descripcion}</span>: {n.cubierta.toLocaleString("es-CO")} de {n.cantidad.toLocaleString("es-CO")} cubiertas
                    {n.cubierta >= n.cantidad ? <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">Cubierto</span> : !cancelada && <span className="text-slate-600"> · faltan {(n.cantidad - n.cubierta).toLocaleString("es-CO")}</span>}
                    <span className="text-slate-600"> · {pesos(n.valorUnitario)} c/u</span></p>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label={`${n.descripcion}: ${p}% cubierto`} aria-valuenow={p} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-emerald-600" style={{ width: `${p}%` }} /></div>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <h2 id="hitos" className="mt-6 scroll-mt-4 text-lg font-semibold">Hitos</h2>
      <ol className="list-decimal pl-5 text-sm">{hit.map((h) => <li key={h.orden}>{h.descripcion}: {copConUsdc(h.monto, c.tasa_cop_usdc)}{noSeEjecutara(c.estado, h.estado) && ` · ${HITO_NO_EJECUTADO}`}</li>)}</ol>
      {c.estado === "publicada" && (
        <p className="mt-8 rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950">
          Si esta campaña no llega a su meta antes del plazo o se detiene, RS puede cancelarla. Lo que no se haya liberado no se devuelve y está destinado al Fondo de Reciclando Sonrisas para otras campañas, pero moverlo del escrow necesita además la firma del grupo: si el grupo no firma, se queda en el escrow. Cada traslado se publica con su transacción.
        </p>
      )}
      <div className="mt-8 flex flex-wrap gap-3">
        {c.estado === "publicada" && (
          <Link href={sesion ? `/donador/donar/${c.id}` : "/ingresar"} className="rounded-lg bg-emerald-700 px-5 py-2.5 font-medium text-white hover:bg-emerald-800">Donar</Link>
        )}
        <Link
          href={`/campanas/${c.id}/transparencia`}
          className={c.estado === "publicada" ? "rounded-lg border border-emerald-700 px-5 py-2.5 font-medium text-emerald-800 hover:bg-emerald-50" : "rounded-lg bg-emerald-700 px-5 py-2.5 font-medium text-white hover:bg-emerald-800"}
        >Ver transparencia: recibido, liberado y evidencias</Link>
        {(c.estado === "publicada" || c.estado === "en_ejecucion") && (
          <Link href={sesion ? `/donador/especie/nueva?campana=${c.id}` : "/ingresar"} className="rounded-lg border border-emerald-700 px-5 py-2.5 font-medium text-emerald-800 hover:bg-emerald-50">Donar en especie</Link>
        )}
      </div>
      {!sesion && (c.estado === "publicada" || c.estado === "en_ejecucion") && (
        <p className="mt-3 text-sm text-slate-600">Para donar necesitas ingresar con tu wallet Stellar. <Link href="/ingresar" className="text-emerald-700 underline">Ingresar</Link></p>
      )}
    </main>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<Cargando />}><Contenido params={params} /></Suspense>;
}
