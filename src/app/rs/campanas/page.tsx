import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { Badge, cop } from "@/app/grupo/campanas/comun";
import Cargando from "@/components/Cargando";

type SP = Promise<{ estado?: string | string[] }>;
const FILTROS = ["en_revision", "corregida", "aprobada", "rechazada", "descartada", "publicada", "en_ejecucion", "completada", "cancelada", "borrador", "todas"];

async function Contenido({ searchParams }: { searchParams: SP }) {
  await connection();
  await requireRole("rs");
  const sp = await searchParams;
  const raw = Array.isArray(sp.estado) ? sp.estado[0] : sp.estado;
  const estado = raw && FILTROS.includes(raw) ? raw : "en_revision";
  const { rows } = await db().query(
    `SELECT c.id, c.titulo, c.estado, c.presupuesto, g.nombre_organizacion,
            (SELECT count(*)::int FROM hito h WHERE h.campana_id = c.id) AS hitos,
            (SELECT count(*)::int FROM hito h WHERE h.campana_id = c.id AND h.estado = 'liberado') AS liberados
       FROM campana c JOIN grupo g ON g.id = c.grupo_id
     WHERE ($1 = 'todas' OR c.estado = $1) ORDER BY c.titulo`, [estado],
  );
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
      <h1 className="text-3xl font-bold">Revisión de campañas</h1>
      <nav className="mt-4 flex flex-wrap gap-2 text-sm">
        {FILTROS.map((f) => (
          <Link key={f} href={`/rs/campanas?estado=${f}`} className={`rounded-full border px-3 py-1 ${f === estado ? "bg-emerald-700 text-white" : "hover:bg-slate-50"}`}>{f === "todas" ? "Todas" : f.replace("_", " ")}</Link>
        ))}
      </nav>
      {rows.length === 0 && <p className="mt-6 text-slate-600">No hay campañas en este estado.</p>}
      <ul className="mt-6 divide-y rounded-xl border border-slate-200">
        {rows.map((c) => (
          <li key={c.id}>
            <Link href={`/rs/campanas/${c.id}`} className="flex items-center justify-between gap-4 p-4 hover:bg-slate-50">
              <span><span className="font-medium">{c.titulo}</span><br /><span className="text-sm text-slate-500">{c.nombre_organizacion} · {cop(c.presupuesto)}{(c.estado === "en_ejecucion" || c.estado === "completada") && ` · ${c.liberados} de ${c.hitos} hitos liberados`}</span></span>
              <Badge estado={c.estado} />
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return <Suspense fallback={<Cargando />}><Contenido searchParams={searchParams} /></Suspense>;
}
