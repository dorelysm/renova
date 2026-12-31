import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import RegistroForm from "@/components/auth/RegistroForm";
import { leerRegistro } from "@/lib/auth/session";

async function Contenido() {
  // Sin prueba de propiedad de la wallet no se puede registrar.
  const wallet = await leerRegistro();
  if (!wallet) redirect("/ingresar");
  return <RegistroForm wallet={wallet} />;
}

export default function Page() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-16">
      <Link href="/" className="text-sm text-emerald-700 hover:underline">← Inicio</Link>
      <h1 className="mt-4 text-3xl font-bold">Crear cuenta</h1>
      <p className="mt-2 text-slate-600">Tu wallet no está registrada todavía. Completa estos datos para continuar.</p>
      <Suspense fallback={<p className="mt-6 text-sm text-slate-500">Cargando…</p>}>
        <Contenido />
      </Suspense>
    </main>
  );
}
