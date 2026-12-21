import { Suspense } from "react";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { bandejaPendientes } from "@/lib/dominio/bandeja";
import { pasosDeBandeja } from "@/lib/dominio/siguiente";
import QueSigue from "@/components/QueSigue";
import Pendiente from "@/components/Pendiente";
import Acciones from "@/components/Acciones";
import { ACCIONES_RS } from "@/lib/acciones";
import { requireRole } from "@/lib/auth/session";
import { ROLES } from "@/lib/roles";
import Cargando from "@/components/Cargando";

async function Contenido() {
  await connection();
  const u = await requireRole("rs");
  const pasos = pasosDeBandeja(await bandejaPendientes(db()));
  return (
    <>
      <Pendiente aviso={false} titulo={`Hola, ${u.nombre}`} detalle={ROLES.rs.detalle} />
      <QueSigue pasos={pasos} />
      <Acciones acciones={ACCIONES_RS} />
    </>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<Cargando />}>
      <Contenido />
    </Suspense>
  );
}
