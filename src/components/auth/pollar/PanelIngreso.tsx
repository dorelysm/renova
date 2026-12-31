"use client";

import { useEffect, useState } from "react";
import type { PollarClient } from "@pollar/core";
import { PollarProvider, usePollar } from "@pollar/react";
import "@pollar/react/styles.css";
import { cerrarSesionPollar, conLimite, direccionVerificada, firmarConPollar, rechazarPendientes } from "./cliente";
import { AvisoPollar, BOTON } from "./comun";
import { marcarSesionPollar, olvidarPollar, recordarPollar, SIN_CERRAR } from "./direccion";

async function ingresar(cliente: PollarClient) {
  const direccion = await direccionVerificada(cliente);
  const res = await fetch(`/api/auth/challenge?wallet=${encodeURIComponent(direccion)}`);
  if (!res.ok) throw new Error("No se pudo iniciar el desafío.");
  const { xdr } = await res.json();
  const firmado = await firmarConPollar(xdr, direccion);
  const verificacion = await fetch("/api/auth/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ xdr: firmado }),
  });
  const data = await verificacion.json().catch(() => ({}));
  if (!verificacion.ok) throw new Error("No se pudo verificar la firma. Intenta de nuevo.");
  recordarPollar(direccion);
  window.location.assign(data.registro ? "/registro" : data.destino ?? "/");
  return true;
}

// Nunca ingresa solo: una sesión de Pollar guardada se muestra y la persona decide.
function Cuenta({ abrir }: { abrir: boolean }) {
  const { wallet, isAuthenticated, openLoginModal, getClient } = usePollar();
  const [listo, setListo] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getClient().ready().then(() => setListo(true), () => setError("No se pudo cargar el ingreso con Google o correo."));
  }, [getClient]);

  // Se llegó aquí pulsando el botón: se abre el ingreso, salvo que ya haya una cuenta abierta.
  useEffect(() => {
    if (abrir && listo && getClient().getAuthState().step !== "authenticated") openLoginModal();
    // Solo una vez, al terminar de cargar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listo]);

  /** `accion` devuelve true si la página está navegando: los botones siguen desactivados. */
  async function correr(accion: () => Promise<boolean | void>) {
    setOcupado(true);
    setError(null);
    try {
      if (await accion()) return;
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "No se completó el ingreso.");
    }
    setOcupado(false);
  }

  const entrar = () => {
    marcarSesionPollar();
    openLoginModal();
  };

  async function cerrar() {
    await conLimite(cerrarSesionPollar(), 15000).catch(() => {
      throw new Error(SIN_CERRAR);
    });
    olvidarPollar();
  }

  const otraCuenta = () => correr(async () => {
    await cerrar();
    entrar();
  });

  return (
    <div className="max-w-md">
      {isAuthenticated ? (
        <div className="rounded-xl border border-slate-200 p-4 text-sm">
          <p>Cuenta de Google o correo abierta:</p>
          <p className="mt-1 break-all font-medium">{getClient().getUserProfile()?.mail || wallet?.address || "Preparando tu cuenta…"}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button className={BOTON} disabled={ocupado} onClick={() => correr(() => ingresar(getClient()))}>
              {ocupado ? "Ingresando…" : "Continuar con esta cuenta"}
            </button>
            <button className="text-emerald-700 underline disabled:opacity-60" disabled={ocupado} onClick={otraCuenta}>Usar otra cuenta</button>
            <button className="text-emerald-700 underline disabled:opacity-60" disabled={ocupado} onClick={() => correr(cerrar)}>Cerrar sesión de Pollar</button>
          </div>
        </div>
      ) : (
        <button className={BOTON} disabled={!listo} onClick={entrar}>Entrar con Google o correo</button>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <AvisoPollar />
    </div>
  );
}

export default function PanelIngreso({ client, abrir }: { client: PollarClient; abrir: boolean }) {
  useEffect(() => () => rechazarPendientes(client), [client]);
  return (
    <PollarProvider client={client}>
      <Cuenta abrir={abrir} />
    </PollarProvider>
  );
}
