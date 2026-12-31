import { Suspense } from "react";
import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { aportesSinCertificado } from "@/lib/dominio/certificados";
import { urlTx } from "@/lib/explorer";
import EmitirCertificado from "./AccionesCertificado";
import Cargando from "@/components/Cargando";
import EnlaceExplorer from "@/components/EnlaceExplorer";

async function Contenido() {
  await connection();
  await requireRole("rs");
  const pendientes = await aportesSinCertificado(db());
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
      <h1 className="text-3xl font-bold">Certificados de donación</h1>
      <p className="mt-2 text-sm text-slate-600">Aportes confirmados en la red que aún no tienen certificado. El donador lo ve y lo descarga en PDF desde su panel.</p>
      {pendientes.length === 0 && <p className="mt-6 text-slate-600">No hay aportes pendientes de certificar.</p>}
      <ul className="mt-6 space-y-4">
        {pendientes.map((a) => (
          <li key={a.aporteId} className="rounded-xl border border-slate-200 p-5">
            <p className="font-semibold">{a.campana}</p>
            <p className="text-sm text-slate-600">{a.donador} · {a.monto.toLocaleString("es-CO", { maximumFractionDigits: 7 })} USDC · {new Date(a.fecha).toLocaleDateString("es-CO")}</p>
            <EnlaceExplorer valor={a.txHash} href={urlTx(a.txHash)} className="break-all font-mono text-xs text-emerald-700 underline">{a.txHash}</EnlaceExplorer>
            <div className="mt-3"><EmitirCertificado aporteId={a.aporteId} /></div>
          </li>
        ))}
      </ul>
    </main>
  );
}

export default function Page() {
  return <Suspense fallback={<Cargando />}><Contenido /></Suspense>;
}
