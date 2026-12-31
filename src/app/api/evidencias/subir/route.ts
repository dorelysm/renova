import { NextResponse, connection } from "next/server";
import { solicitudPostValida } from "@/lib/auth/seguridad";
import { requireRole } from "@/lib/auth/session";
import { conConexion } from "@/lib/dominio/campanas-db";
import { recibirSubida } from "@/lib/recibir-subida";
import { ErrorDominio, MAX_BYTES, nuevaClave, registrarEvidencia, validarArchivo, verificarHitoSubible } from "@/lib/dominio/evidencias";
import { subirObjeto } from "@/lib/storage";

// Grupo: sube una evidencia (multipart) para un hito propio.
export async function POST(req: Request) {
  await connection();
  if (!solicitudPostValida(req.headers, { json: false })) return NextResponse.json({ error: "Solicitud no válida." }, { status: 400 });
  const u = await requireRole("grupo");
  const f = await recibirSubida(req, u.id, MAX_BYTES, "El archivo supera el máximo de 5 MB.");
  if (f instanceof Response) return f;
  const hitoId = f.get("hitoId");
  const descripcion = f.get("descripcion");
  const archivo = f.get("archivo");
  if (typeof hitoId !== "string" || typeof descripcion !== "string" || !(archivo instanceof File))
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  if (archivo.size > MAX_BYTES) return NextResponse.json({ error: "El archivo supera el máximo de 5 MB." }, { status: 400 });
  try {
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    const v = validarArchivo(bytes);
    const { campanaId } = await conConexion((c) => verificarHitoSubible(c, hitoId, u.id));
    const key = nuevaClave(campanaId, hitoId, v.ext);
    await subirObjeto(key, bytes, v.mime);
    await conConexion((c) => registrarEvidencia(c, {
      hitoId, usuarioId: u.id, archivoKey: key, sha256: v.sha256, descripcion, cumplePrivacidad: f.get("privacidad") === "true",
    }));
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ErrorDominio) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error(e);
    return NextResponse.json({ error: "Error interno." }, { status: 500 });
  }
}
