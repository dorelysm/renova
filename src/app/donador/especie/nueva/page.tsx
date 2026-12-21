import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { exigirDonadorVerificado } from "@/lib/auth/donador";
import { db } from "@/lib/db";
import FormularioEspecie from "./FormularioEspecie";
import { necesidadesDeCampana } from "@/lib/dominio/necesidades";
import Cargando from "@/components/Cargando";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Contenido({ searchParams }: { searchParams: Promise<{ campana?: string }> }) {
  await connection();
  const { campana } = await searchParams;
  if (!campana || !UUID.test(campana)) notFound();
  await exigirDonadorVerificado();
  const c = (await db().query("SELECT id, titulo FROM campana WHERE id = $1 AND estado IN ('publicada','en_ejecucion')", [campana])).rows[0];
  if (!c) notFound();
  const necesidades = (await necesidadesDeCampana(db(), c.id)).map((n) => ({ id: n.id, descripcion: n.descripcion, disponible: n.disponible, valorUnitario: n.valorUnitario }));
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-12">
      <Link href={`/campanas/${c.id}`} className="text-sm text-emerald-700 underline">← Volver a la campaña</Link>
      <h1 className="mt-2 text-3xl font-bold">Donar en especie</h1>
      <p className="mt-1 text-slate-600">Para <strong>{c.titulo}</strong>. RS revisa tu donación antes de aceptarla.</p>
      <div className="mt-6"><FormularioEspecie campanaId={c.id} necesidades={necesidades} /></div>
    </main>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<{ campana?: string }> }) {
  return <Suspense fallback={<Cargando />}><Contenido searchParams={searchParams} /></Suspense>;
}
