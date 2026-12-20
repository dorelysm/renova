import { Suspense } from "react";
import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import FormularioCampana from "../FormularioCampana";
import Cargando from "@/components/Cargando";

async function Contenido() {
  await connection();
  await requireRole("grupo");
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
      <h1 className="text-3xl font-bold">Nueva campaña</h1>
      <FormularioCampana soloLectura={false} inicial={{ titulo: "", descripcion: "", meta: "", presupuesto: "", lineaTematica: "", ods: [], entregables: [""], hitos: [{ descripcion: "", monto: "" }], necesidades: [] }} />
    </main>
  );
}

export default function Page() {
  return <Suspense fallback={<Cargando />}><Contenido /></Suspense>;
}
