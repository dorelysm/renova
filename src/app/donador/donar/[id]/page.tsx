import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { exigirDonadorVerificado } from "@/lib/auth/donador";
import { db } from "@/lib/db";
import { clavePollar } from "@/lib/pollar";
import { metaUsdc, montoFondeado, restante } from "@/lib/dominio/donaciones";
import Donar from "@/components/donaciones/Donar";
import Cargando from "@/components/Cargando";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Contenido({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const usuario = await exigirDonadorVerificado();
  const c = (await db().query(
    "SELECT id, titulo, estado, (plazo_financiacion IS NULL OR plazo_financiacion <= now()) AS vencida, escrow_id FROM campana WHERE id = $1 AND estado IN ('publicada','en_ejecucion')",
    [id],
  )).rows[0];
  if (!c) notFound();
  const meta = await metaUsdc(db(), id).catch(() => null);
  const fondeado = await montoFondeado(db(), id);
  const resto = meta == null ? 0 : restante(meta, fondeado);
  const abierta = c.estado === "publicada" && !c.vencida && !!c.escrow_id && resto > 0;
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-12">
      <Link href={`/campanas/${id}`} className="text-sm text-emerald-700 underline">← Volver a la campaña</Link>
      <h1 className="mt-2 text-3xl font-bold">Aportar a {c.titulo}</h1>
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-slate-500">Monto a recaudar</dt><dd>{meta == null ? "—" : `${meta} USDC`}</dd>
        <dt className="text-slate-500">Fondeado</dt><dd>{fondeado} USDC</dd>
        <dt className="text-slate-500">Falta</dt><dd>{resto} USDC</dd>
      </dl>
      <div className="mt-6">
        {abierta ? (
          <Donar campanaId={id} restante={resto} wallet={usuario.wallet} />
        ) : (
          <p className="rounded-lg border border-slate-200 p-4 text-slate-700">
            {!c.escrow_id ? "La campaña aún no tiene escrow." : c.estado !== "publicada" || resto <= 0 ? "Esta campaña ya no recibe aportes." : "El plazo de financiación terminó."}
          </p>
        )}
      </div>
      {abierta && (
        <section className="mt-8 rounded-lg bg-slate-50 p-4 text-sm text-slate-700">
          <h2 className="font-semibold">Cómo llega tu donación</h2>
          <ol className="mt-1 list-decimal space-y-1 pl-5">
            <li>Tú, donante verificado, eliges cuánto USDC aportar.</li>
            <li>Renova prepara la transacción y tú la firmas en tu wallet. Renova nunca ve tu clave.{clavePollar() && " Si entraste con Google o correo, firmas con la wallet cuya clave guarda Pollar, que además puede firmar con ella en tu nombre. Renova no ve la clave."}</li>
            <li>El dinero queda en un contrato de garantía (escrow) de esa campaña en Stellar. No pasa al grupo de una vez: se libera por partes y solo la fundación puede liberarlo.</li>
            <li>El grupo sube la evidencia de un hito y firma que está completado; la fundación la revisa, la aprueba y libera solo esa parte (menos una pequeña comisión del servicio de escrow).</li>
          </ol>
        </section>
      )}
      <section className="mt-8 rounded-lg bg-slate-50 p-4 text-sm text-slate-700">
        <h2 className="font-semibold">Para aportar en la red de pruebas necesitas</h2>
        <ul className="mt-1 list-disc pl-5">
          <li>Tu wallet necesita XLM de prueba para las comisiones.</li>
          <li>Necesita la trustline de USDC y saldo USDC de prueba: puedes pedirlo en <a href="https://faucet.circle.com" target="_blank" rel="noreferrer" className="text-emerald-700 underline">faucet.circle.com</a>.</li>
        </ul>
      </section>
    </main>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<Cargando />}><Contenido params={params} /></Suspense>;
}
