"use client";

import { useState } from "react";
import { firmarConWallet, post } from "./firmar";

/**
 * Revoca el sello. Normal: dos pasos con la firma del emisor (clawback en la red). Con `soloEnRenova` (sello de un emisor
 * anterior, cuya clave ya no está disponible): solo se marca revocado en Renova, sin transacción; lo puede hacer RS o admin.
 */
export default function RevocarSello({ grupoId, nombre, soloEnRenova = false }: { grupoId: string; nombre: string; soloEnRenova?: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [cargando, setCargando] = useState(false);
  const [paso, setPaso] = useState("");
  const [error, setError] = useState<string | null>(null);

  const motivoOk = motivo.trim().length >= 5 && motivo.trim().length <= 300;

  async function revocar() {
    if (!motivoOk) return;
    const aviso = soloEnRenova
      ? `¿Revocar el Sello Renova de ${nombre} solo en Renova? No se hace ninguna transacción: el sello antiguo sigue en la red, pero la organización deja de figurar como habilitada y no podrá crear campañas nuevas.`
      : `¿Revocar el Sello Renova de ${nombre}? Se recuperará el sello y no podrá crear campañas nuevas.`;
    if (!window.confirm(aviso)) return;
    setCargando(true);
    setError(null);
    try {
      if (soloEnRenova) {
        setPaso("Revocando en Renova…");
        await post("/api/habilitacion/revocacion/local", { grupoId, motivo: motivo.trim() });
      } else {
        setPaso("Preparando la revocación…");
        const r = await post("/api/habilitacion/revocacion/preparar", { grupoId, motivo: motivo.trim() });
        setPaso("Firma la revocación del sello…");
        await post("/api/habilitacion/revocacion/confirmar", { grupoId, motivo: motivo.trim(), xdr: await firmarConWallet(String(r.xdr)) });
      }
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "No se completó la revocación.");
    } finally {
      setCargando(false);
      setPaso("");
    }
  }

  if (!abierto) {
    return (
      <button onClick={() => setAbierto(true)} className="rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50">
        {soloEnRenova ? "Revocar solo en Renova" : "Revocar sello"}
      </button>
    );
  }

  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium" htmlFor={`motivo-${grupoId}`}>Motivo de la revocación</label>
      <textarea
        id={`motivo-${grupoId}`}
        value={motivo}
        onChange={(e) => setMotivo(e.target.value)}
        maxLength={300}
        rows={3}
        className="w-full rounded-lg border border-slate-300 p-2 text-sm"
        placeholder="Describe por qué se revoca (5 a 300 caracteres)"
      />
      <div className="flex gap-2">
        <button onClick={revocar} disabled={cargando || !motivoOk} className="rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-60">
          {cargando ? paso || "Procesando…" : "Confirmar revocación"}
        </button>
        <button onClick={() => setAbierto(false)} disabled={cargando} className="rounded-lg border border-slate-300 px-4 py-2 text-sm disabled:opacity-60">
          Cancelar
        </button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
