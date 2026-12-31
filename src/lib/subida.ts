// Lectura acotada de formularios multipart. Sin imports para poder probarla con node (scripts/test-subidas.mjs).

/** Margen sobre el tamaño del archivo para los límites y campos de texto del multipart. */
export const MARGEN_MULTIPART = 64 * 1024;

/** Subidas por usuario, compartidas entre las rutas de subida. */
export const MAX_SUBIDAS = 30;
export const VENTANA_SUBIDAS_SEG = 600;

/**
 * Como req.formData(), pero sin guardar en memoria más de `maxBytes`: rechaza por Content-Length y, como
 * puede faltar o mentir, cuenta los bytes y corta el stream al pasarse.
 */
export async function leerFormulario(req: Request, maxBytes: number): Promise<FormData | "grande" | "invalida"> {
  if (Number(req.headers.get("content-length")) > maxBytes) {
    req.body?.cancel().catch(() => {});
    return "grande";
  }
  if (!req.body) return "invalida";
  try {
    const lector = req.body.getReader();
    const partes: Uint8Array<ArrayBuffer>[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        lector.cancel().catch(() => {});
        return "grande";
      }
      partes.push(value as Uint8Array<ArrayBuffer>);
    }
    const tipo = req.headers.get("content-type") ?? "";
    return await new Response(new Blob(partes), { headers: { "content-type": tipo } }).formData();
  } catch {
    return "invalida";
  }
}
