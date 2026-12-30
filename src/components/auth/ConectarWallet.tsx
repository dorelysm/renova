"use client";

import { useState } from "react";

// El kit de wallets solo funciona en el navegador: se carga bajo demanda al pulsar el botón.
async function firmarDesafio(): Promise<{ xdr: string } | { error: string }> {
  const { StellarWalletsKit } = await import("@creit.tech/stellar-wallets-kit/sdk");
  const { defaultModules } = await import("@creit.tech/stellar-wallets-kit/modules/utils");
  const { Networks } = await import("@creit.tech/stellar-wallets-kit/types");

  StellarWalletsKit.init({ modules: defaultModules(), network: Networks.TESTNET });
  const { address } = await StellarWalletsKit.authModal();

  const res = await fetch(`/api/auth/challenge?wallet=${encodeURIComponent(address)}`);
  if (!res.ok) return { error: "No se pudo iniciar el desafío." };
  const { xdr, networkPassphrase } = await res.json();

  const { signedTxXdr } = await StellarWalletsKit.signTransaction(xdr, { networkPassphrase, address });
  return { xdr: signedTxXdr };
}

export default function ConectarWallet() {
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function conectar() {
    setCargando(true);
    setError(null);
    try {
      const firmado = await firmarDesafio();
      if ("error" in firmado) {
        setError(firmado.error);
        setCargando(false);
        return;
      }
      const res = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ xdr: firmado.xdr }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError("No se pudo verificar la firma. Intenta de nuevo.");
        setCargando(false);
        return;
      }
      window.location.assign(data.registro ? "/registro" : data.destino ?? "/");
      return; // El botón sigue desactivado mientras navega.
    } catch {
      // Cerrar el modal o rechazar la firma también cae aquí.
      setError("No se completó la conexión con la wallet.");
      setCargando(false);
    }
  }

  return (
    <div>
      <button
        onClick={conectar}
        disabled={cargando}
        className="rounded-lg bg-emerald-700 px-5 py-2.5 font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
      >
        {cargando ? "Conectando…" : "Conectar wallet"}
      </button>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    </div>
  );
}
