import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { donadorDeUsuario } from "@/lib/dominio/donadores";
import { puedeAportar } from "@/lib/dominio/donaciones";
import { fundEscrow } from "@/lib/trustless/client";
import { esUUID, mensajeFondeo, respuestaGenerica } from "@/lib/trustless/enviar";

export async function POST(req: Request) {
  await connection();
  const u = await requireRole("donador");
  const body = await req.json().catch(() => ({}));
  try {
    const d = await donadorDeUsuario(db(), u.id);
    if (!d || d.estado !== "verificado") return Response.json({ error: "Tu cuenta aún no está verificada para donar." }, { status: 403 });
    const campanaId = esUUID(body?.campanaId) ? body.campanaId : null;
    if (!campanaId) return Response.json({ error: "Campaña no válida." }, { status: 400 });
    if (body?.aceptaFondoRS !== true) return Response.json({ error: "Debes aceptar la condición sobre los fondos no liberados." }, { status: 400 });
    const c = (await db().query("SELECT escrow_id FROM campana WHERE id = $1", [campanaId])).rows[0];
    if (!c) return Response.json({ error: "Campaña no encontrada." }, { status: 404 });
    // Verificación orientativa; la definitiva (con bloqueo) ocurre al reservar el aporte en confirmar.
    const v = await puedeAportar(db(), campanaId, body?.monto);
    if (!v.ok) return Response.json({ error: v.error }, { status: 409 });
    if (!c.escrow_id) return Response.json({ error: "La campaña aún no tiene escrow." }, { status: 409 });
    const { xdr } = await fundEscrow({ contractId: c.escrow_id, signer: u.wallet, amount: body.monto });
    return Response.json({ xdr });
  } catch (e) {
    const claro = mensajeFondeo(e);
    if (claro) return Response.json({ error: claro }, { status: 422 });
    return respuestaGenerica("aportes/preparar", e);
  }
}
