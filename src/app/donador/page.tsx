import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import Acciones from "@/components/Acciones";
import { ACCIONES_DONADOR } from "@/lib/acciones";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/session";
import { textoCop } from "@/lib/cop";
import { aportesEnProceso, proyectosDelDonador } from "@/lib/dominio/aportes";
import Portada from "./Portada";
import QueSigue from "@/components/QueSigue";
import { pasosDeDonador } from "@/lib/dominio/siguiente";
import Cargando from "@/components/Cargando";

const monto = (n: number, m: string) => `${n.toLocaleString("es-CO", { maximumFractionDigits: 2 })} ${m}`;

const cop = (usdc: number, tasa: number | null) => {
  const t = textoCop(usdc, tasa);
  return t ? <span className="text-slate-500"> ({t})</span> : null;
};

async function Contenido() {
  await connection();
  const u = await requireRole("donador");
  const [proyectos, enProceso] = await Promise.all([proyectosDelDonador(db(), u.id), aportesEnProceso(db(), u.id)]);

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
      <h1 className="text-3xl font-bold">Hola, {u.nombre}</h1>
      <p className="mt-2 text-slate-600">Los proyectos que apoyas. Entra a cada uno para ver en qué se usó tu aporte.</p>
      <QueSigue
        className="mt-6 max-w-3xl"
        pasos={pasosDeDonador(proyectos.length, enProceso)}
        vacio={enProceso.length > 0 ? "Tu aporte está en camino: no tienes nada más que hacer por ahora." : "Todo al día. Entra a un proyecto para ver en qué se usó tu aporte."}
      />

      {enProceso.length > 0 && (
        <section className="mt-8" aria-label="Aportes sin confirmar">
          <h2 className="text-lg font-semibold">Aportes sin confirmar</h2>
          <ul className="mt-3 space-y-2">
            {enProceso.map((a) => (
              <li key={a.id} className={`rounded-lg border p-3 text-sm ${a.estado === "pendiente" ? "border-amber-300 bg-amber-50 text-amber-900" : "border-red-200 bg-red-50 text-red-900"}`}>
                <span className="font-medium">{a.estado === "pendiente" ? "Pendiente" : "Fallido"}</span> · {a.campana} · {monto(a.monto, "USDC")} · {new Date(a.fecha).toLocaleDateString("es-CO", { timeZone: "America/Bogota" })}
                <span className="mt-1 block">
                  {a.estado === "pendiente"
                    ? "Estamos esperando la confirmación de la red. Se actualiza solo; no vuelvas a firmar."
                    : "La red rechazó la transacción y no se registró el aporte. Puedes intentarlo de nuevo."}
                  {a.estado === "fallido" && <> <Link className="underline" href={`/donador/donar/${a.campanaId}`}>Donar de nuevo</Link></>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {proyectos.length === 0 ? (
        <p className="mt-8 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">Aún no tienes aportes confirmados.</p>
      ) : (
        <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {proyectos.map((p) => (
            <li key={p.id}>
              <Link href={`/donador/proyectos/${p.id}`} className="block overflow-hidden rounded-xl border border-slate-200 transition hover:shadow-md">
                <Portada titulo={p.titulo} linea={p.linea} />
                <div className="p-4">
                  <h2 className="font-semibold">{p.titulo}</h2>
                  {p.cancelada && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800">Cancelada</span>}
                  <p className="mt-1 text-sm text-slate-600">
                    Aportaste <span className="font-medium text-emerald-700">{monto(p.aportado, "USDC")}</span>{cop(p.aportado, p.tasa)} · Monto a recaudar: {monto(p.meta, p.moneda)}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Acciones acciones={ACCIONES_DONADOR} />
    </main>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<Cargando />}>
      <Contenido />
    </Suspense>
  );
}
