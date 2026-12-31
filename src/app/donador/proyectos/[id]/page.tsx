import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { textoCop } from "@/lib/cop";
import { detalleDelDonador } from "@/lib/dominio/aportes";
import Portada from "../../Portada";
import Cargando from "@/components/Cargando";
import EnlaceExplorer from "@/components/EnlaceExplorer";
import { urlTx } from "@/lib/explorer";
import AvisoCancelacion from "@/components/AvisoCancelacion";
import { transparenciaCampana } from "@/lib/dominio/transparencia";
import { etiquetaHito } from "@/lib/hitos";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ESTADO_HITO: Record<string, string> = {
  pendiente: "Pendiente",
  evidencia_enviada: "Evidencia en revisión",
  aprobado: "Aprobado",
  liberado: "Fondos liberados",
};
const monto = (n: number, m: string) => `${n.toLocaleString("es-CO", { maximumFractionDigits: 2 })} ${m}`;

const cop = (usdc: number, tasa: number | null) => {
  const t = textoCop(usdc, tasa);
  return t ? <span className="text-slate-500"> ({t})</span> : null;
};

async function Contenido({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const u = await requireRole("donador");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const d = await detalleDelDonador(db(), u.id, id);
  if (!d) notFound();
  const t = await transparenciaCampana(db(), id);
  const aportado = d.aportes.reduce((s, a) => s + a.monto, 0);

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
      <Link href="/donador" className="text-sm text-emerald-700 hover:underline">← Mis proyectos</Link>
      <div className="mt-4 overflow-hidden rounded-xl border border-slate-200">
        <Portada titulo={d.titulo} linea={null} alto="h-48" />
        <div className="p-5">
          <h1 className="text-2xl font-bold">{d.titulo}</h1>
          {d.descripcion && <p className="mt-2 text-slate-600">{d.descripcion}</p>}
          <p className="mt-3 text-sm text-slate-600">
            Aportaste <span className="font-medium text-emerald-700">{monto(aportado, "USDC")}</span>{cop(aportado, d.tasa)} · Monto a recaudar: {monto(d.meta, d.moneda)}
          </p>
          {d.moneda === "COP" && <p className="mt-1 text-xs text-slate-500">Tasa COP/USDC pendiente: el monto a recaudar y los hitos se muestran en COP.</p>}
        </div>
      </div>

      {t && <AvisoCancelacion t={t} />}

      <section className="mt-8">
        <h2 className="text-lg font-semibold">En qué se usó tu aporte</h2>
        <ol className="mt-3 space-y-3">
          {d.hitos.map((h) => (
            <li key={h.orden} className="rounded-lg border border-slate-200 p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="font-medium">{h.orden}. {h.descripcion} <span className="font-normal text-slate-500">({monto(h.monto, d.moneda)})</span></p>
                <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs">{etiquetaHito(t?.estado, h.estado, ESTADO_HITO)}</span>
              </div>
              {h.atribuido > 0 && <p className="mt-1 text-sm text-emerald-700">De tu aporte: {monto(h.atribuido, "USDC")}{cop(h.atribuido, d.tasa)}</p>}
              {h.evidencias.map((e, i) => (
                <p key={i} className="mt-2 text-sm text-slate-600">
                  Evidencia ({new Date(e.fecha).toLocaleDateString("es-CO", { timeZone: "America/Bogota" })}){e.descripcion ? `: ${e.descripcion}` : ""}
                </p>
              ))}
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-8">
        <h2 className="text-lg font-semibold">Mis aportes a este proyecto</h2>
        <ul className="mt-3 space-y-1 text-sm text-slate-600">
          {d.aportes.map((a) => (
            <li key={a.tx_hash}>
              {new Date(a.fecha).toLocaleDateString("es-CO", { timeZone: "America/Bogota" })} · {monto(a.monto, "USDC")}{cop(a.monto, d.tasa)}{a.anonimo ? " · anónimo" : ""} ·{" "}
              <EnlaceExplorer valor={a.tx_hash} href={urlTx(a.tx_hash)} className="text-emerald-700 hover:underline">
                {a.tx_hash.slice(0, 8)}…
              </EnlaceExplorer>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<Cargando />}><Contenido params={params} /></Suspense>;
}
