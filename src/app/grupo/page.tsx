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
import { disputante } from "@/lib/dominio/cancelacion";
import { campanaTraslado, leerTraslado } from "@/lib/trustless/traslado";

/** ¿La campaña cancelada espera la firma del grupo? Si no se puede leer el escrow, no se anuncia el paso. */
async function faltaDisputa(campanaId: string): Promise<boolean> {
  try {
    const c = await campanaTraslado(campanaId);
    if (!c) return false;
    const { paso, roles } = await leerTraslado(c);
    return paso.tipo === "disputar" && disputante(roles).esGrupo;
  } catch (e) {
    console.error("[grupo] no se pudo leer el escrow:", e instanceof Error ? e.message : String(e));
    return false;
  }
}

async function Contenido() {
  await connection();
  const u = await requireRole("grupo");
  const pasos = await pasosDeGrupo(db(), u.id, faltaDisputa);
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
