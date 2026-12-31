"use client";

import { useCallback, useEffect, useState, type ComponentType } from "react";
import type { PollarClient } from "@pollar/core";
import { clavePublica, exigirClientePollar } from "./cliente";
import { AvisoPollar, BOTON } from "./comun";
import { haySesionPollar, marcarSesionPollar } from "./direccion";

type Cargado = { Panel: ComponentType<{ client: PollarClient; abrir: boolean }>; client: PollarClient; abrir: boolean };

// El SDK de Pollar solo se descarga al pulsar el botón, o si ya puede haber una sesión suya.
export default function IngresoPollar() {
  const [hayClave, setHayClave] = useState(false);
  const [cargado, setCargado] = useState<Cargado | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState(false);

  const cargar = useCallback(async (abrir: boolean) => {
    setCargando(true);
    setError(false);
    try {
      const [client, modulo] = await Promise.all([exigirClientePollar(), import("./PanelIngreso")]);
      setCargado({ Panel: modulo.default, client, abrir });
    } catch {
      setError(true);
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    clavePublica().then((clave) => {
      if (!clave) return;
      setHayClave(true);
      if (haySesionPollar()) cargar(false);
    }, () => {});
  }, [cargar]);

  if (cargado) return <cargado.Panel client={cargado.client} abrir={cargado.abrir} />;
  if (!hayClave) return null;
  return (
    <div className="max-w-md">
      <button
        className={BOTON}
        disabled={cargando}
        onClick={() => {
          marcarSesionPollar();
          cargar(true);
        }}
      >
        {cargando ? "Cargando…" : "Entrar con Google o correo"}
      </button>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">No se pudo cargar el ingreso con Google o correo. Pulsa el botón para reintentar.</p>}
      <AvisoPollar />
    </div>
  );
}
