"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

const MAX_LADO = 1200;
const MAX_BYTES = 1.5 * 1024 * 1024;

/** Reduce la imagen en el navegador (lado máximo 1200 px, JPG) hasta que quepa en 1,5 MB. */
async function reducir(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, MAX_LADO / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * k);
  canvas.height = Math.round(bmp.height * k);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Tu navegador no puede procesar la imagen.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  for (const q of [0.85, 0.7, 0.55, 0.4]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", q));
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw new Error("La imagen sigue siendo muy pesada. Prueba con otra más pequeña.");
}

export default function SubirImagen({ destino, actualId, actualSrc, etiqueta, ayuda }: { destino: string; actualId?: string | null; actualSrc?: string | null; etiqueta: string; ayuda?: string }) {
  const router = useRouter();
  const [archivo, setArchivo] = useState<File | null>(null);
  const [consentimiento, setConsentimiento] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [ok, setOk] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!archivo) return;
    setError(""); setOk(false); setOcupado(true);
    try {
      const blob = await reducir(archivo);
      const f = new FormData();
      f.set("destino", destino);
      f.set("consentimiento", String(consentimiento));
      f.set("archivo", new File([blob], "imagen.jpg", { type: "image/jpeg" }));
      const res = await fetch("/api/imagenes", { method: "POST", body: f });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? "No se pudo subir la imagen.");
      setOk(true); setArchivo(null); setConsentimiento(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo subir la imagen.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form onSubmit={enviar} className="rounded-xl border border-slate-200 p-4">
      <p className="font-medium">{etiqueta}</p>
      {ayuda && <p className="mt-1 text-sm text-slate-600">{ayuda}</p>}
      {actualId && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={actualSrc ?? `/api/imagenes/${actualId}`} alt={etiqueta} className="mt-3 h-40 w-full max-w-sm rounded-lg border border-slate-200 object-cover" />
      )}
      <input
        type="file" accept="image/jpeg,image/png,image/webp" aria-label={etiqueta}
        onChange={(e) => { setArchivo(e.target.files?.[0] ?? null); setOk(false); }}
        className="mt-3 block w-full text-sm file:mr-3 file:rounded-lg file:border file:border-slate-300 file:bg-white file:px-3 file:py-1.5 file:text-sm"
      />
      <label className="mt-3 flex items-start gap-2 text-sm">
        <input type="checkbox" checked={consentimiento} onChange={(e) => setConsentimiento(e.target.checked)} className="mt-1" />
        <span>Confirmo que tengo autorización para publicar esta imagen. Si aparecen niños, niñas o adolescentes, cuento con el permiso de sus responsables.</span>
      </label>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      {ok && <p role="status" className="mt-2 text-sm text-emerald-700">Imagen publicada.</p>}
      <button type="submit" disabled={!archivo || !consentimiento || ocupado} className="mt-3 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50">
        {ocupado ? "Subiendo…" : actualId ? "Cambiar imagen" : "Subir imagen"}
      </button>
    </form>
  );
}
