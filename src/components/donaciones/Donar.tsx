"use client";

import { useCallback, useEffect, useState, type ComponentType } from "react";
import type { PollarClient } from "@pollar/core";
import { useDireccionPollar } from "../auth/pollar/direccion";
import { firmarConWallet, post } from "../habilitacion/firmar";

type Pollar = { Panel: ComponentType<{ client: PollarClient; onListo: () => void }>; client: PollarClient };

export default function Donar({ campanaId, restante, wallet }: { campanaId: string; restante: number; wallet: string }) {
  const esPollar = useDireccionPollar() === wallet;
  const [pollar, setPollar] = useState<Pollar | null>(null);
  const [falloPollar, setFalloPollar] = useState(false);
  const [intento, setIntento] = useState(0);
  const [pollarListo, setPollarListo] = useState(false);
  const marcarListo = useCallback(() => setPollarListo(true), []);
  const [monto, setMonto] = useState("");
  const [anonimo, setAnonimo] = useState(false);
  const [acepta, setAcepta] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [paso, setPaso] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [hash, setHash] = useState<string | null>(null);
  // XDR ya firmado cuyo registro falló: se reintenta el MISMO envío (no se firma ni se cobra de nuevo).
  const [firmado, setFirmado] = useState<{ signedXdr: string; monto: number } | null>(null);

  useEffect(() => {
    if (!esPollar) return;
    // Solo se carga si se ingresó con Google o correo.
    Promise.all([
      import("../auth/pollar/cliente").then((m) => m.exigirClientePollar()),
      import("../auth/pollar/PanelDonar"),
    ]).then(
      ([client, modulo]) => setPollar({ Panel: modulo.default, client }),
      () => setFalloPollar(true),
    );
  }, [esPollar, intento]);

  async function confirmar(signedXdr: string, n: number) {
    setPaso("Enviando a la red…");
    try {
      const c = await post("/api/aportes/confirmar", { campanaId, monto: n, anonimo, signedXdr, aceptaFondoRS: acepta });
      setFirmado(null);
      setHash(String(c.hash));
    } catch (err) {
      setFirmado({ signedXdr, monto: n });
      throw err;
    }
  }

  async function reintentar() {
    if (!firmado) return;
    setCargando(true);
    setError(null);
    try {
      await confirmar(firmado.signedXdr, firmado.monto);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "No se completó el registro.");
    } finally {
      setCargando(false);
      setPaso("");
    }
  }

  async function donar(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(monto);
    if (!Number.isFinite(n) || n <= 0) return setError("Ingresa un monto mayor que cero.");
    if (n > restante) return setError(`El monto no puede superar lo que falta (${restante} USDC).`);
    if (!acepta) return setError("Debes aceptar la condición sobre los fondos no liberados.");
    setCargando(true);
    setError(null);
    try {
      if (esPollar) {
        // Antes de preparar, para no dejar un aporte pendiente si la sesión venció.
        setPaso("Comprobando tu sesión…");
        const { exigirClientePollar, exigirSesionDe } = await import("../auth/pollar/cliente");
        await exigirSesionDe(await exigirClientePollar(), wallet);
      }
      setPaso("Preparando el aporte…");
      const p = await post("/api/aportes/preparar", { campanaId, monto: n, anonimo, aceptaFondoRS: acepta });
      setPaso("Firma el aporte en tu wallet…");
      const signedXdr = await firmarConWallet(String(p.xdr));
      await confirmar(signedXdr, n);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "No se completó el aporte.");
    } finally {
      setCargando(false);
      setPaso("");
    }
  }

  if (hash) {
    return (
      <div role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm">
        <p className="font-semibold text-emerald-900">¡Gracias! Tu aporte quedó registrado.</p>
        <p className="mt-1 break-all text-slate-700">Transacción: {hash}</p>
        <a href={`https://stellar.expert/explorer/testnet/tx/${hash}`} target="_blank" rel="noreferrer" className="mt-2 inline-block text-emerald-700 underline">
          Ver en Stellar Expert
        </a>
      </div>
    );
  }

  return (
    <>
    {esPollar && (
      <div className="mb-4 rounded-lg border border-slate-200 p-4 text-sm">
        <p>Tu wallet de Google o correo (para pedir USDC de prueba):</p>
        <p className="mt-1 break-all font-mono text-xs">{wallet}</p>
      </div>
    )}
    {pollar && <pollar.Panel client={pollar.client} onListo={marcarListo} />}
    {falloPollar && (
      <div role="alert" className="mb-4 text-sm text-red-700">
        <p>No se pudo cargar la firma con Google o correo.</p>
        <button type="button" className="mt-1 underline" onClick={() => { setFalloPollar(false); setIntento((i) => i + 1); }}>Reintentar</button>
      </div>
    )}
    <form onSubmit={donar} className="space-y-4">
      <div>
        <label htmlFor="monto" className="block text-sm font-medium">Monto (USDC)</label>
        <input
          id="monto"
          type="number"
          inputMode="decimal"
          step="any"
          min="0"
          value={monto}
          onChange={(e) => setMonto(e.target.value)}
          required
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
        />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={anonimo} onChange={(e) => setAnonimo(e.target.checked)} />
        Aportar de forma anónima
      </label>
      <p className="text-xs text-slate-500">Tu nombre no se mostrará en vistas públicas; la plataforma y el equipo de Renova sí conocen tu aporte.</p>
      <div role="note" className="rounded-lg border-2 border-amber-400 bg-amber-50 p-4 text-sm text-amber-950">
        <p>
          <strong>Antes de aportar:</strong> si esta campaña no llega a su meta antes del plazo o se detiene, RS puede cancelarla. Lo que no se haya liberado no se devuelve y está destinado al Fondo de Reciclando Sonrisas para otras campañas, pero moverlo del escrow necesita además la firma del grupo: si el grupo no firma, se queda en el escrow. Cada traslado se publica con su transacción. Lo ya liberado a hitos aprobados no cambia.
        </p>
        <label className="mt-3 flex items-center gap-2 font-medium">
          <input type="checkbox" checked={acepta} onChange={(e) => setAcepta(e.target.checked)} required />
          Entiendo y acepto
        </label>
      </div>
      <button type="submit" disabled={cargando || firmado !== null || !acepta || (esPollar && !pollarListo)} className="rounded-lg bg-emerald-700 px-5 py-2.5 font-medium text-white hover:bg-emerald-800 disabled:opacity-60">
        {cargando ? paso || "Procesando…" : "Aportar"}
      </button>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {firmado && (
        <div className="text-sm text-slate-700">
          <p>Tu transacción ya está firmada: no la firmes otra vez. Pulsa «Reintentar registro» para volver a confirmarla.</p>
          <button type="button" onClick={reintentar} disabled={cargando} className="mt-2 rounded-lg border border-emerald-700 px-4 py-2 font-medium text-emerald-800 hover:bg-emerald-50 disabled:opacity-60">
            Reintentar registro
          </button>
        </div>
      )}
    </form>
    </>
  );
}
