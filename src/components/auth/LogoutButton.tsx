"use client";

import { useState } from "react";
import { haySesionPollar, olvidarPollar, SIN_CERRAR } from "./pollar/direccion";

export default function LogoutButton() {
  const [saliendo, setSaliendo] = useState(false);

  async function salir() {
    setSaliendo(true);
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    if (haySesionPollar()) {
      // La sesión de Renova ya se cerró: un fallo o demora de Pollar no bloquea la salida.
      try {
        const { cerrarSesionPollar, conLimite } = await import("./pollar/cliente");
        await conLimite(cerrarSesionPollar(), 15000);
        olvidarPollar();
      } catch {
        window.alert(SIN_CERRAR);
      }
    }
    window.location.assign("/");
  }
  return (
    <button onClick={salir} disabled={saliendo} className="rounded-lg border border-slate-300 px-3 py-1 text-sm hover:bg-slate-50 disabled:opacity-60">
      {saliendo ? "Saliendo…" : "Salir"}
    </button>
  );
}
