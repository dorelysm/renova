import { Suspense } from "react";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { bandejaPendientes } from "@/lib/dominio/bandeja";
import { pasosDeBandeja } from "@/lib/dominio/siguiente";
import QueSigue from "@/components/QueSigue";
import Pendiente from "@/components/Pendiente";
import Acciones from "@/components/Acciones";
import { ACCIONES_ADMIN_PROPIAS, ACCIONES_RS } from "@/lib/acciones";
import { requireRole } from "@/lib/auth/session";
import { ROLES } from "@/lib/roles";
import Cargando from "@/components/Cargando";

async function Contenido() {
  await connection();
  const u = await requireRole("admin");
  const pasos = pasosDeBandeja(await bandejaPendientes(db()));
  return (
    <>
      <Pendiente aviso={false} titulo={`Hola, ${u.nombre}`} detalle={ROLES.admin.detalle} />
      <QueSigue pasos={pasos} vacio="Todo al día. No hay pendientes de operación." />
      <Acciones acciones={ACCIONES_ADMIN_PROPIAS} encabezado="Administración" />
      <Acciones acciones={ACCIONES_RS} encabezado="Operación de Reciclando Sonrisas" detalle="El administrador también puede operar estas secciones." />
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
