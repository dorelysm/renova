import { NextResponse, connection } from "next/server";
import { solicitudPostValida } from "@/lib/auth/seguridad";
import { requireRole } from "@/lib/auth/session";
import { conConexion } from "@/lib/dominio/campanas-db";
import { recibirSubida } from "@/lib/recibir-subida";
import { ErrorDominio, MAX_IMAGEN, esUuid, guardarFotoGrupo, guardarPortada, validarImagen } from "@/lib/dominio/imagenes";

// Grupo: sube la foto de su perfil (destino "perfil") o la portada de una campaña propia (destino = id).
export async function POST(req: Request) {
  await connection();
  if (!solicitudPostValida(req.headers, { json: false })) return NextResponse.json({ error: "Solicitud no válida." }, { status: 400 });
  const u = await requireRole("grupo");
  const f = await recibirSubida(req, u.id, MAX_IMAGEN, "La imagen supera 1,5 MB.");
  if (f instanceof Response) return f;
  const destino = f.get("destino");
  const archivo = f.get("archivo");
  if (typeof destino !== "string" || !(archivo instanceof File)) return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  if (destino !== "perfil" && !esUuid(destino)) return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  if (archivo.size > MAX_IMAGEN) return NextResponse.json({ error: "La imagen supera 1,5 MB." }, { status: 400 });
  const consentimiento = f.get("consentimiento") === "true";
  try {
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    const v = validarImagen(bytes);
    const id = await conConexion((c) => destino === "perfil"
      ? guardarFotoGrupo(c, u.id, bytes, v, consentimiento)
      : guardarPortada(c, u.id, destino, bytes, v, consentimiento));
    return NextResponse.json({ ok: true, id });
  } catch (e) {
    if (e instanceof ErrorDominio) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error(e);
    return NextResponse.json({ error: "Error interno." }, { status: 500 });
  }
}
