"use client";

import { useState } from "react";
import { useDireccionPollar } from "./pollar/direccion";

export default function RegistroForm({ wallet }: { wallet: string }) {
  const [elegido, setRol] = useState<"grupo" | "donador">("grupo");
  // Con Google o correo solo se registran donantes (regla de interfaz, no un control de seguridad).
  const esPollar = useDireccionPollar() === wallet;
  const rol = esPollar ? "donador" : elegido;
  const [nombre, setNombre] = useState("");
  const [contacto, setContacto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/registro", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rol, nombre, contacto }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "No se pudo completar el registro.");
        return;
      }
      window.location.assign(data.destino ?? "/");
    } catch {
      setError("No se pudo completar el registro.");
    } finally {
      setEnviando(false);
    }
  }

  const campo = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2";
  return (
    <form onSubmit={enviar} className="mt-6 space-y-5">
      <fieldset>
        <legend className="text-sm font-medium">Quiero registrarme como</legend>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {([["grupo", "Grupo beneficiario"], ["donador", "Donador"]] as const).filter(([v]) => !esPollar || v === "donador").map(([v, t]) => (
            <label key={v} className={`cursor-pointer rounded-xl border p-4 ${rol === v ? "border-emerald-600 bg-emerald-50" : "border-slate-200"}`}>
              <input type="radio" name="rol" value={v} checked={rol === v} onChange={() => setRol(v)} className="mr-2" />
              {t}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block text-sm font-medium">
        {rol === "grupo" ? "Nombre de la organización" : "Nombre o razón social"}
        <input required minLength={2} maxLength={120} value={nombre} onChange={(e) => setNombre(e.target.value)} className={campo} />
      </label>
      <label className="block text-sm font-medium">
        Contacto (correo o teléfono)
        <input required minLength={3} maxLength={200} value={contacto} onChange={(e) => setContacto(e.target.value)} className={campo} />
      </label>
      <p className="text-xs text-slate-500">Estos datos se guardan fuera de la cadena y no se publican.</p>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <button disabled={enviando} className="rounded-lg bg-emerald-700 px-5 py-2.5 font-medium text-white hover:bg-emerald-800 disabled:opacity-60">
        {enviando ? "Registrando…" : "Crear cuenta"}
      </button>
    </form>
  );
}
