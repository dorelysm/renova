import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { ESTADOS_EDITABLES, type Estado } from "@/lib/dominio/campanas";
import { avanceDeCampana } from "@/lib/dominio/ejecucion";
import { imagenIncrustada } from "@/lib/dominio/imagenes";
import FormularioCampana from "../FormularioCampana";
import { Badge } from "../comun";
import Cargando from "@/components/Cargando";
import SubirImagen from "@/components/SubirImagen";
import AvanceHitos from "@/components/AvanceHitos";
import PanelTraslado from "@/components/escrow/PanelTraslado";
import { etiquetaCancelacion } from "@/lib/dominio/cancelacion";
import { tieneEscrowReal } from "@/lib/comision";
import { HITO_NO_EJECUTADO, noSeEjecutara } from "@/lib/hitos";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Contenido({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const u = await requireRole("grupo");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const c = (await db().query(
    "SELECT c.* FROM campana c JOIN grupo g ON g.id = c.grupo_id WHERE c.id = $1 AND g.usuario_id = $2", [id, u.id],
  )).rows[0];
  if (!c) notFound();
  // Solo la categoría: la nota de RS es privada.
  const cancelacion = (await db().query("SELECT categoria FROM cancelacion WHERE campana_id=$1", [id])).rows[0];
  const portada = await imagenIncrustada(db(), c.portada_id); // la ruta pública no sirve portadas sin publicar
  const ent = (await db().query("SELECT descripcion FROM entregable WHERE campana_id=$1 ORDER BY id", [id])).rows;
  const hit = (await db().query("SELECT descripcion, monto, estado FROM hito WHERE campana_id=$1 ORDER BY orden", [id])).rows;
  const nec = (await db().query("SELECT descripcion, cantidad, valor_unitario FROM necesidad_especie WHERE campana_id=$1 ORDER BY orden", [id])).rows;
  const hist = (await db().query("SELECT estado_anterior, estado_nuevo, comentario, fecha FROM historial_estado WHERE campana_id=$1 ORDER BY fecha DESC", [id])).rows;
  const obs = c.estado === "rechazada" ? hist.find((h) => h.estado_nuevo === "rechazada" && h.comentario) : null;
  const editable = ESTADOS_EDITABLES.includes(c.estado as Estado);
  const enEjecucion = c.estado === "en_ejecucion" || c.estado === "completada";
  const conEvidencias = enEjecucion || c.estado === "aprobada" || c.estado === "publicada";
  const avance = enEjecucion ? await avanceDeCampana(db(), id) : [];

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-bold">{c.titulo}</h1><Badge estado={c.estado} />
        {conEvidencias && <Link href={`/grupo/campanas/${id}/evidencias`} className="ml-auto rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800">Evidencias de los hitos</Link>}
      </div>
      {c.estado === "en_ejecucion" && (
        <section className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <p className="font-medium">¡Tu campaña alcanzó la meta y está en ejecución!</p>
          <p className="mt-1">Para recibir los fondos, demuestra cada hito: sube la evidencia, firma que está completado y espera la revisión de RS.</p>
        </section>
      )}
      {cancelacion && (
        <section className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-950">
          <p className="font-semibold">Cancelada: {etiquetaCancelacion(cancelacion.categoria)}.</p>
          <p className="mt-1">Ya no se reciben donaciones ni evidencias y no se liberan más hitos. Si queda saldo sin liberar, está destinado al Fondo de Reciclando Sonrisas. <Link href={`/campanas/${id}/transparencia`} className="underline">Ver traslados y montos</Link></p>
        </section>
      )}
      {c.estado === "cancelada" && (
        // Consulta la red: con su propio Suspense no frena el resto de la página.
        <Suspense fallback={<p className="mt-4 text-sm text-slate-600">Consultando el escrow…</p>}>
          <PanelTraslado campanaId={id} usuario={u} />
        </Suspense>
      )}
      {obs && (
        <section className="mt-4 rounded-lg border border-orange-200 bg-orange-50 p-4 text-sm text-orange-900">
          <p className="font-medium">Observaciones de Renova</p>
          <p className="mt-1 whitespace-pre-wrap">{obs.comentario}</p>
          <p className="mt-2 text-xs">Corrige la campaña y vuelve a enviarla (quedará pendiente de aprobación).</p>
        </section>
      )}
      <div className="mt-6">
        {editable ? (
          <SubirImagen destino={id} actualId={c.portada_id} actualSrc={portada} etiqueta="Portada de la campaña" ayuda="La imagen que verán los donadores en la lista y en la página de la campaña. Se muestra cuando la campaña se publique." />
        ) : (
          <>
            {portada ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={portada} alt="Portada de la campaña" className="aspect-[16/9] w-full rounded-xl object-cover" />
            ) : (
              <p className="text-sm text-slate-600">Esta campaña no tiene portada.</p>
            )}
            <p className="mt-2 text-sm text-slate-600">La portada no se puede cambiar después de enviar la campaña a revisión.</p>
          </>
        )}
      </div>
      <FormularioCampana
        soloLectura={!editable}
        notasHitos={hit.map((h) => (noSeEjecutara(c.estado, h.estado) ? HITO_NO_EJECUTADO : null))}
        reenvio={c.estado === "rechazada"}
        inicial={{
          id, titulo: c.titulo, descripcion: c.descripcion ?? "", meta: String(Number(c.meta)), presupuesto: String(Number(c.presupuesto)),
          lineaTematica: c.linea_tematica ?? "", ods: c.ods ?? [],
          entregables: ent.length ? ent.map((e) => e.descripcion) : [""],
          necesidades: nec.map((n) => ({ descripcion: n.descripcion, cantidad: String(Number(n.cantidad)), valorUnitario: String(Number(n.valor_unitario)) })),
          hitos: hit.length ? hit.map((h) => ({ descripcion: h.descripcion, monto: String(Number(h.monto)) })) : [{ descripcion: "", monto: "" }],
        }}
      />
      {avance.length > 0 && <AvanceHitos hitos={avance} rol="grupo" hrefEvidencias={`/grupo/campanas/${id}/evidencias`} conComision={tieneEscrowReal(c.escrow_id)} />}
      <section className="mt-10">
        <h2 className="text-lg font-semibold">Historial</h2>
        <ul className="mt-2 space-y-1 text-sm text-slate-600">
          {hist.map((h, i) => (
            <li key={i}>{new Date(h.fecha).toLocaleString("es-CO")}: {h.estado_anterior ?? "—"} → {h.estado_nuevo}{h.comentario ? ` (${h.comentario})` : ""}</li>
          ))}
        </ul>
      </section>
    </main>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<Cargando />}><Contenido params={params} /></Suspense>;
}
