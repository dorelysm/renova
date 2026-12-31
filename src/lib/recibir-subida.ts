import { permitirPeticion } from "@/lib/auth/seguridad";
import { db } from "@/lib/db";
import { MARGEN_MULTIPART, MAX_SUBIDAS, VENTANA_SUBIDAS_SEG, leerFormulario } from "@/lib/subida";

/**
 * Frecuencia y tamaño de una subida de `usuarioId` (ya autenticado). Devuelve el formulario o la respuesta de error.
 * El límite de frecuencia se cuenta antes de leer el cuerpo.
 */
export async function recibirSubida(req: Request, usuarioId: string, maxArchivo: number, mensajeGrande: string): Promise<FormData | Response> {
  // Si la base falla, no se bloquea la subida (se registra).
  const permitido = await permitirPeticion(db(), `subida:${usuarioId}`, MAX_SUBIDAS, VENTANA_SUBIDAS_SEG).catch((e) => {
    console.error("[limite] subida:", e instanceof Error ? e.message : e);
    return true;
  });
  if (!permitido) {
    return Response.json({ error: "Demasiadas subidas. Espera unos minutos." }, { status: 429, headers: { "Retry-After": String(VENTANA_SUBIDAS_SEG) } });
  }
  const f = await leerFormulario(req, maxArchivo + MARGEN_MULTIPART);
  if (f === "grande") return Response.json({ error: mensajeGrande }, { status: 413 });
  if (f === "invalida") return Response.json({ error: "Solicitud inválida." }, { status: 400 });
  return f;
}
