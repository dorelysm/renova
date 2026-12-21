import { Suspense } from "react";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { pasosDeGrupo } from "@/lib/dominio/siguiente";
import QueSigue from "@/components/QueSigue";
import Pendiente from "@/components/Pendiente";
import Acciones from "@/components/Acciones";
import { ACCIONES_GRUPO } from "@/lib/acciones";
import { requireRole } from "@/lib/auth/session";
import { ROLES } from "@/lib/roles";
import Cargando from "@/components/Cargando";

async function Contenido() {
  await connection();
  const u = await requireRole("grupo");
  const pasos = await pasosDeGrupo(db(), u.id);
  return (
    <>
      <Pendiente aviso={false} titulo={`Hola, ${u.nombre}`} detalle={ROLES.grupo.detalle} />
      <QueSigue pasos={pasos} />
      <Acciones acciones={ACCIONES_GRUPO} />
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
