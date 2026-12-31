import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { conConexion } from "@/lib/dominio/campanas-db";
import { ErrorCancelacion, cancelarCampana } from "@/lib/dominio/cancelacion";
import { esUUID } from "@/lib/trustless/enviar";

// RS: cancela una campaña publicada o en ejecución (RF-49). No mueve fondos: eso se firma aparte.
export async function POST(req: Request) {
  await connection();
  const u = await requireRole("rs");
  const body = await req.json().catch(() => ({}));
  if (!esUUID(body?.campanaId)) return Response.json({ error: "Solicitud inválida." }, { status: 400 });
  try {
    await conConexion((db) => cancelarCampana(db, body.campanaId, u.id, body.categoria, body.nota));
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof ErrorCancelacion) return Response.json({ error: e.message }, { status: 409 });
    console.error("[campanas/cancelar]", e instanceof Error ? e.message : e);
    return Response.json({ error: "Error interno." }, { status: 500 });
  }
}
