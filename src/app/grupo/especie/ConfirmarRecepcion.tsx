"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

// El servidor vuelve a validar el tamaño.
const MAX_BYTES = 5 * 1024 * 1024;

export default function ConfirmarRecepcion({ id }: { id: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = e.currentTarget;
    const datos = new FormData(form);
    datos.set("privacidad", datos.get("privacidad") ? "true" : "false");
    const archivo = datos.get("archivo");
    if (archivo instanceof File && archivo.size > MAX_BYTES) { setError("El archivo supera el máximo de 5 MB."); return; }
    setOcupado(true);
    try {
      const r = await fetch(`/api/especie/${id}/recepcion`, { method: "POST", body: datos });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setError(j.error ?? "No se pudo confirmar."); return; }
      form.reset();
      router.refresh();
    } catch { setError("Error de red. Intenta de nuevo."); } finally { setOcupado(false); }
  }

  return (
    <form onSubmit={enviar} className="space-y-3 rounded-lg border border-slate-200 p-4">
      <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        Privacidad: no subas fotos con rostros identificables de menores ni datos personales. Desenfoca o recorta antes de subir.
      </p>
      <input name="archivo" type="file" required accept="image/jpeg,image/png,image/webp,application/pdf" aria-label="Evidencia de la recepción" className="block w-full text-sm" />
      <p className="text-xs text-slate-500">Foto o acta de recibido. JPG, PNG, WebP o PDF. Máximo 5 MB.</p>
      <label className="block text-xs font-medium">Zona general donde se recibió (opcional)
        <input name="zona" maxLength={80} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input name="privacidad" type="checkbox" required className="mt-1" />
        <span>Confirmo que la evidencia cumple la política de privacidad.</span>
      </label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button disabled={ocupado} className="rounded-lg bg-emerald-700 px-5 py-2 font-medium text-white hover:bg-emerald-800 disabled:opacity-50">{ocupado ? "Enviando..." : "Confirmar recepción"}</button>
    </form>
  );
}
