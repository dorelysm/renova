import { NextResponse } from "next/server";
import { connection } from "next/server";
import { solicitudPostValida } from "@/lib/auth/seguridad";
import { requireRole } from "@/lib/auth/session";
import { conConexion } from "@/lib/dominio/campanas-db";
import { actualizarCampana, crearBorrador, enviarARevision, ErrorDominio, type CampanaInput } from "@/lib/dominio/campanas";

// Grupo: crea o actualiza una campaña; con enviar=true la sube y envía a revisión.
export async function POST(req: Request) {
  await connection();
  if (!solicitudPostValida(req.headers)) return NextResponse.json({ error: "Solicitud no válida." }, { status: 400 });
  const u = await requireRole("grupo");
  let b: { id?: string; enviar?: boolean; datos?: CampanaInput };
  try { b = await req.json(); } catch { return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 }); }
  if (!b.datos || typeof b.datos !== "object") return NextResponse.json({ error: "Faltan datos." }, { status: 400 });
  // Id de un borrador propio: se devuelve también en el error para que el reintento no cree otro.
  let idPropio: string | undefined;
  try {
    const id = await conConexion(async (c) => {
      const g = await c.query("SELECT id FROM grupo WHERE usuario_id = $1", [u.id]);
      const grupoId = g.rows[0]?.id as string | undefined;
      if (!grupoId) throw new ErrorDominio("Tu usuario no tiene una organización registrada.");
      let id = b.id;
      if (id) {
        const own = await c.query("SELECT 1 FROM campana WHERE id = $1 AND grupo_id = $2", [id, grupoId]);
        if (!own.rows[0]) throw new ErrorDominio("Campaña no encontrada.");
        idPropio = id;
        await actualizarCampana(c, id, b.datos!);
      } else {
        id = await crearBorrador(c, grupoId, b.datos!, u.id);
        idPropio = id;
      }
      if (b.enviar) await enviarARevision(c, id, u.id);
      return id;
    });
    return NextResponse.json({ id });
  } catch (e) {
    if (e instanceof ErrorDominio) return NextResponse.json({ error: e.message, id: idPropio }, { status: 400 });
    console.error(e);
    return NextResponse.json({ error: "Error interno.", id: idPropio }, { status: 500 });
  }
}
