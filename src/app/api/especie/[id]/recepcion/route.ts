import { NextResponse, connection } from "next/server";
import { randomUUID } from "node:crypto";
import { solicitudPostValida } from "@/lib/auth/seguridad";
import { requireRole } from "@/lib/auth/session";
import { conConexion } from "@/lib/dominio/campanas-db";
import { recibirSubida } from "@/lib/recibir-subida";
import { ErrorDominio, MAX_BYTES, validarArchivo } from "@/lib/dominio/evidencias";
import { ErrorEspecie, confirmarRecepcion } from "@/lib/dominio/especie";
import { subirObjeto } from "@/lib/storage";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Grupo receptor: confirma la recepción subiendo evidencia (foto o acta) con su hash SHA-256 (RF-54).
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  if (!solicitudPostValida(req.headers, { json: false })) return NextResponse.json({ error: "Solicitud no válida." }, { status: 400 });
  const u = await requireRole("grupo");
  const { id } = await ctx.params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  const f = await recibirSubida(req, u.id, MAX_BYTES, "El archivo supera el máximo de 5 MB.");
  if (f instanceof Response) return f;
  const archivo = f.get("archivo");
  const zona = f.get("zona");
  if (!(archivo instanceof File)) return NextResponse.json({ error: "Adjunta la evidencia de la recepción." }, { status: 400 });
  if (archivo.size > MAX_BYTES) return NextResponse.json({ error: "El archivo supera el máximo de 5 MB." }, { status: 400 });
  try {
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    const v = validarArchivo(bytes);
    const privacidad = f.get("privacidad") === "true";
    // Se valida el permiso y el estado antes de subir el archivo al bucket.
    const fila = (await conConexion((c) => c.query(
      `SELECT de.estado, de.recepcion_confirmada_en, g.usuario_id AS grupo_usuario FROM donacion_especie de
         JOIN campana ca ON ca.id = de.campana_id JOIN grupo g ON g.id = ca.grupo_id WHERE de.id = $1`, [id],
    ))).rows[0];
    if (!fila || fila.grupo_usuario !== u.id) throw new ErrorEspecie("Solo el grupo receptor confirma la recepción.");
    if (fila.estado !== "en_transito") throw new ErrorEspecie("Solo se confirma la recepción de una donación en tránsito.");
    if (!privacidad) throw new ErrorEspecie("Confirma que la evidencia cumple la política de privacidad.");
    const key = `evidencias-especie/${id}/${randomUUID()}.${v.ext}`;
    await subirObjeto(key, bytes, v.mime);
    await conConexion((c) => confirmarRecepcion(c, id, u.id, { sha256: v.sha256, key, zona: typeof zona === "string" ? zona : undefined, cumplePrivacidad: privacidad }));
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ErrorEspecie || e instanceof ErrorDominio) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error(e);
    return NextResponse.json({ error: "Error interno." }, { status: 500 });
  }
}
