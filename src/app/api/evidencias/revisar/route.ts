import { NextResponse, connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { conConexion } from "@/lib/dominio/campanas-db";
import { ErrorDominio, revisarHito } from "@/lib/dominio/evidencias";

// RS: aprobar o rechazar (con motivo) la evidencia de un hito.
export async function POST(req: Request) {
  await connection();
  const u = await requireRole("rs");
  let b: { hitoId?: unknown; decision?: unknown; comentario?: unknown; evidenciaIds?: unknown };
  try { b = (await req.json()) ?? {}; } catch { return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 }); }
  if (typeof b.hitoId !== "string" || (b.decision !== "aprobar" && b.decision !== "rechazar"))
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  const hitoId = b.hitoId;
  const decision = b.decision;
  try {
    await conConexion((c) => revisarHito(c, hitoId, decision, u.id, b.evidenciaIds, typeof b.comentario === "string" ? b.comentario : undefined));
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ErrorDominio) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error(e);
    return NextResponse.json({ error: "Error interno." }, { status: 500 });
  }
}
