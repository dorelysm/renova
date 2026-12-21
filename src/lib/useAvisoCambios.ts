"use client";
import { useEffect } from "react";

/** Avisa al cerrar o recargar la pestaña si hay cambios sin guardar (#84, Fase 3). */
export function useAvisoCambios(sucio: boolean) {
  useEffect(() => {
    if (!sucio) return;
    const aviso = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [sucio]);
}
