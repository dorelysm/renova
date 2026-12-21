import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { Badge, cop } from "./comun";
import Cargando from "@/components/Cargando";

async function Contenido() {
  await connection();
  const u = await requireRole("grupo");
  const { rows } = await db().query(
    `SELECT c.id, c.titulo, c.estado, c.presupuesto,
            (SELECT count(*)::int FROM hito h WHERE h.campana_id = c.id) AS hitos,
            (SELECT count(*)::int FROM hito h WHERE h.campana_id = c.id AND h.estado = 'liberado') AS liberados,
            (SELECT count(*)::int FROM hito h WHERE h.campana_id = c.id AND h.estado = 'pendiente') AS por_demostrar
       FROM campana c JOIN grupo g ON g.id = c.grupo_id WHERE g.usuario_id = $1 ORDER BY c.titulo`,
    [u.id],
  );
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-bold">Mis campañas</h1>
        <Link href="/grupo/campanas/nueva" className="rounded-lg bg-emerald-700 px-4 py-2 font-medium text-white hover:bg-emerald-800">Nueva campaña</Link>
      </div>
      {rows.length === 0 && <p className="mt-6 text-slate-600">Aún no tienes campañas.</p>}
      <ul className="mt-6 divide-y rounded-xl border border-slate-200">
        {rows.map((c) => (
          <li key={c.id}>
            <Link href={`/grupo/campanas/${c.id}`} className="flex items-center justify-between gap-4 p-4 hover:bg-slate-50">
              <span><span className="font-medium">{c.titulo}</span><br /><span className="text-sm text-slate-500">{cop(c.presupuesto)}</span>
                {c.estado === "en_ejecucion" && <><br /><span className="text-sm font-medium text-emerald-800">{c.liberados} de {c.hitos} hitos liberados{c.por_demostrar > 0 ? ` · ${c.por_demostrar} por demostrar` : ""}: abrir la campaña para subir evidencias</span></>}</span>
              <Badge estado={c.estado} />
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}

export default function Page() {
  return <Suspense fallback={<Cargando />}><Contenido /></Suspense>;
}
