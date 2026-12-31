import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { certificadoDelDonador } from "@/lib/dominio/certificados";
import { urlTx } from "@/lib/explorer";
import EnlaceExplorer from "@/components/EnlaceExplorer";
import { PREFIJO_SIMULADO } from "@/lib/dominio/auditoria";
import ImprimirBoton from "@/components/habilitacion/ImprimirBoton";
import Cargando from "@/components/Cargando";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Contenido({ params }: { params: Promise<{ aporteId: string }> }) {
  await connection();
  const u = await requireRole("donador");
  const { aporteId } = await params;
  if (!UUID.test(aporteId)) notFound();
  const c = await certificadoDelDonador(db(), u.id, aporteId);
  if (!c) notFound();
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
      <style>{`@media print { @page { size: A4 landscape; margin: 12mm; } header, footer, nav { display: none !important; } main { max-width: none !important; padding: 0 !important; } }`}</style>
      <Link href="/donador/certificados" className="text-sm text-emerald-700 underline print:hidden">← Mis certificados</Link>
      <section className="mt-4 rounded-xl border-4 border-double border-emerald-700 p-8 text-center print:break-inside-avoid">
        <p className="text-sm uppercase tracking-widest text-slate-500">Certificado de donación</p>
        <h1 className="mt-2 text-3xl font-bold text-emerald-700">Gracias por tu aporte</h1>
        <p className="mt-6 text-xl font-semibold">{c.donador}</p>
        <p className="mt-2 text-slate-600">aportó <strong>{c.monto.toLocaleString("es-CO", { maximumFractionDigits: 7 })} USDC</strong> a la campaña</p>
        <p className="mt-1 text-lg font-semibold">{c.campana}</p>
        <p className="text-slate-600">de {c.organizacion}</p>
        <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-left text-sm">
          <dt className="text-slate-500">Fecha del aporte</dt><dd>{new Date(c.fechaAporte).toLocaleDateString("es-CO")}</dd>
          <dt className="text-slate-500">Transacción</dt><dd className="break-all font-mono">{c.txHash}</dd>
          <dt className="text-slate-500">Emitido</dt><dd>{new Date(c.emitidoEn).toLocaleDateString("es-CO")} por Reciclando Sonrisas</dd>
          <dt className="text-slate-500">Red</dt><dd>Stellar testnet</dd>
        </dl>
        <p className="mt-6 break-all text-xs text-slate-500">{c.txHash.startsWith(PREFIJO_SIMULADO) ? "Dato simulado: esta transacción no existe en la red." : `Verifica la transacción: ${urlTx(c.txHash)}`}</p>
      </section>
      <div className="mt-6 flex flex-wrap items-center gap-4 print:hidden">
        <ImprimirBoton />
        <EnlaceExplorer valor={c.txHash} href={urlTx(c.txHash)} className="text-emerald-700 underline">Ver en Stellar Expert</EnlaceExplorer>
      </div>
    </main>
  );
}

export default function Page({ params }: { params: Promise<{ aporteId: string }> }) {
  return <Suspense fallback={<Cargando />}><Contenido params={params} /></Suspense>;
}
