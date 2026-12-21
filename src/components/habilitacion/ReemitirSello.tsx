"use client";

import { useState } from "react";
import { firmarConWallet, post } from "./firmar";

/** RS (wallet del emisor actual): configura el emisor y reemite el sello de un grupo ya habilitado. El grupo debe tener su trustline con el emisor actual. */
export default function ReemitirSello({ grupoId }: { grupoId: string }) {
  const [cargando, setCargando] = useState(false);
  const [paso, setPaso] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function reemitir() {
    setCargando(true);
    setError(null);
    try {
      setPaso("Revisando el emisor…");
      const cfg = await post("/api/habilitacion/configurar/preparar");
      if (cfg.xdr) {
        setPaso("Firma la configuración del emisor…");
        await post("/api/habilitacion/configurar/confirmar", { xdr: await firmarConWallet(String(cfg.xdr)) });
      }
      setPaso("Preparando la emisión…");
      const em = await post("/api/habilitacion/emision/preparar", { grupoId, reemitir: true });
      setPaso("Firma la emisión del sello…");
      await post("/api/habilitacion/emision/confirmar", { grupoId, reemitir: true, xdr: await firmarConWallet(String(em.xdr)) });
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "No se completó la reemisión.");
    } finally {
      setCargando(false);
      setPaso("");
    }
  }

  return (
    <div>
      <button onClick={reemitir} disabled={cargando} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60">
        {cargando ? paso || "Procesando…" : "Reemitir con el emisor actual"}
      </button>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
