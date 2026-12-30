// Solo navegador: dirección de la wallet de Pollar con la que se ingresó (no es un secreto).
import { useSyncExternalStore } from "react";

const CLAVE = "renova_pollar_wallet";
// Se marca al empezar un ingreso con Pollar: puede quedar una sesión suya aunque Renova no llegue a abrirse.
const SESION = "renova_pollar_sesion";

export const SIN_CERRAR =
  "No se pudo cerrar la sesión de Pollar en este navegador. Borra los datos de este sitio desde el navegador, sobre todo si el equipo es compartido.";

export function marcarSesionPollar() {
  try {
    localStorage.setItem(SESION, "1");
  } catch {}
}

export function haySesionPollar(): boolean {
  try {
    return localStorage.getItem(SESION) !== null || localStorage.getItem(CLAVE) !== null;
  } catch {
    return false;
  }
}

export function direccionPollar(): string | null {
  try {
    return localStorage.getItem(CLAVE);
  } catch {
    return null;
  }
}

export function recordarPollar(direccion: string) {
  try {
    localStorage.setItem(CLAVE, direccion);
  } catch {}
}

export function olvidarPollar() {
  try {
    localStorage.removeItem(CLAVE);
    localStorage.removeItem(SESION);
  } catch {}
}

function suscribir(avisar: () => void) {
  window.addEventListener("storage", avisar);
  return () => window.removeEventListener("storage", avisar);
}

export function useDireccionPollar(): string | null {
  return useSyncExternalStore(suscribir, direccionPollar, () => null);
}
