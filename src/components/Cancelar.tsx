"use client";
import { useRouter } from "next/navigation";

/** Sale del formulario sin guardar; si hay cambios, pide confirmación (#84, Fase 3). */
export default function Cancelar({ href, sucio, etiqueta = "Cancelar" }: { href: string; sucio: boolean; etiqueta?: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => {
        if (sucio && !window.confirm("Tienes cambios sin guardar. ¿Salir sin guardarlos?")) return;
        router.push(href);
      }}
      className="rounded-lg px-4 py-2.5 font-medium text-slate-700 underline-offset-2 hover:bg-slate-100 hover:underline"
    >
      {etiqueta}
    </button>
  );
}
