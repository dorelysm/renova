import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { bandejaPendientes } from "@/lib/dominio/bandeja";
import { seguimientoDonaciones } from "@/lib/dominio/transparencia";
import Cargando from "@/components/Cargando";

const usdc = (n: number | null) => (n == null ? "—" : `${n.toLocaleString("es-CO", { maximumFractionDigits: 2 })} USDC`);
const ESTADO: Record<string, string> = { publicada: "Publicada", en_ejecucion: "En ejecución", completada: "Completada", cancelada: "Cancelada" };
const VERIF: Record<string, string> = { verificado: "Verificado", pendiente: "Pendiente", rechazado: "Rechazado" };

async function Contenido() {
  await connection();
  await requireRole("rs");
  const [pend, s] = await Promise.all([bandejaPendientes(db()), seguimientoDonaciones(db())]);
  const abiertos = pend.filter((p) => p.cantidad > 0);
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
      <h1 className="text-3xl font-bold">Seguimiento</h1>

      <section className="mt-6">
        <h2 className="text-lg font-semibold">Pendientes</h2>
        {abiertos.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">No hay nada pendiente.</p>
        ) : (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {abiertos.map((p) => (
              <li key={p.clave}>
                <Link href={p.href} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 hover:border-emerald-600">
                  <span className="text-sm">{p.titulo}</span>
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-sm font-semibold text-amber-900">{p.cantidad}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Donaciones</h2>
          <a href="/api/seguimiento/csv" download className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">Descargar CSV</a>
        </div>
        <dl className="mt-3 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 p-4"><dt className="text-xs text-slate-500">Recibido</dt><dd className="text-xl font-semibold text-emerald-700">{usdc(s.totales.recibido)}</dd></div>
          <div className="rounded-xl border border-slate-200 p-4"><dt className="text-xs text-slate-500">Liberado</dt><dd className="text-xl font-semibold">{usdc(s.totales.liberado)}</dd></div>
          <div className="rounded-xl border border-slate-200 p-4"><dt className="text-xs text-slate-500">Pendiente por liberar o trasladar</dt><dd className="text-xl font-semibold">{usdc(s.totales.pendiente)}</dd></div>
        </dl>
        {s.totales.sinTasa > 0 && <p className="mt-2 text-xs text-slate-500">{s.totales.sinTasa} campaña(s) sin tasa COP/USDC congelada no suman en liberado ni pendiente.</p>}

        <h3 className="mt-6 font-medium">Por campaña</h3>
        {s.campanas.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">Aún no hay campañas publicadas.</p>
        ) : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-slate-500"><tr><th className="py-2 pr-3">Campaña</th><th className="pr-3">Estado</th><th className="pr-3">Recibido</th><th className="pr-3">Liberado</th><th>Pendiente</th></tr></thead>
              <tbody>
                {s.campanas.map((c) => (
                  <tr key={c.id} className="border-t border-slate-100">
                    <td className="py-2 pr-3"><Link href={`/campanas/${c.id}/transparencia`} className="text-emerald-700 underline">{c.titulo}</Link><span className="block text-xs text-slate-500">{c.organizacion}</span></td>
                    <td className="pr-3">{ESTADO[c.estado] ?? c.estado}</td>
                    <td className="pr-3">{usdc(c.recibido)}</td><td className="pr-3">{usdc(c.liberado)}</td><td>{usdc(c.pendiente)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <h3 className="mt-6 font-medium">Por donador</h3>
        {s.donadores.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">Aún no hay aportes confirmados.</p>
        ) : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-slate-500"><tr><th className="py-2 pr-3">Donador</th><th className="pr-3">Verificación</th><th className="pr-3">Aportes</th><th className="pr-3">Campañas</th><th>Total</th></tr></thead>
              <tbody>
                {s.donadores.map((d) => (
                  <tr key={d.donador} className="border-t border-slate-100">
                    <td className="py-2 pr-3">{d.donador}</td><td className="pr-3">{VERIF[d.verificacion] ?? d.verificacion}</td>
                    <td className="pr-3">{d.aportes}</td><td className="pr-3">{d.campanas}</td><td>{usdc(d.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}

export default function Page() {
  return <Suspense fallback={<Cargando />}><Contenido /></Suspense>;
}
