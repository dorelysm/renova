"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { firmarConWallet, post } from "@/components/habilitacion/firmar";

// Firma el siguiente paso del traslado al Fondo de RS (o solo revisa la red si no queda nada por firmar).
export default function TrasladoFondos({ campanaId, texto, soloRevisar = false }: { campanaId: string; texto: string; soloRevisar?: boolean }) {
  const router = useRouter();
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function ejecutar() {
    setCargando(true);
    setError(null);
    try {
      const prep = await post("/api/escrow/traslado/preparar", { campanaId, soloRevisar });
      if (!prep.nada) {
        const xdr = await firmarConWallet(String(prep.xdr));
        await post("/api/escrow/traslado/confirmar", { campanaId, paso: prep.paso, xdr });
      }
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "No se completó la operación.");
    } finally {
      setCargando(false);
      router.refresh();
    }
  }

  return (
    <div className="mt-3">
      <button type="button" onClick={ejecutar} disabled={cargando} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60">
        {cargando ? "Procesando…" : texto}
      </button>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
