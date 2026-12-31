import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { ErrorHabilitacion, grupoPorId, registrarRevocacion, selloDeGrupo } from "@/lib/dominio/habilitacion";
import { ErrorSello, getIssuer } from "@/lib/stellar/sello";
import { mensajeSeguro } from "@/lib/errores";

// RS o admin: revoca el sello solo en Renova (sin transacción en la red). Solo para sellos que emitió otra wallet,
// porque el emisor actual no puede firmar su clawback. El sello antiguo queda en la red; el grupo deja de poder crear campañas.
export async function POST(req: Request) {
  await connection();
  const u = await requireRole("rs");
  const body = await req.json().catch(() => ({}));
  try {
    const issuer = getIssuer();
    const motivo = typeof body?.motivo === "string" ? body.motivo.trim() : "";
    if (motivo.length < 5 || motivo.length > 300) {
      return Response.json({ error: "El motivo es obligatorio (5 a 300 caracteres)." }, { status: 400 });
    }
    const g = typeof body?.grupoId === "string" ? await grupoPorId(db(), body.grupoId) : null;
    if (!g) return Response.json({ error: "Grupo no encontrado." }, { status: 404 });
    if (g.estado_habilitacion === "revocado") return Response.json({ ok: true, yaRevocado: true });
    if (g.estado_habilitacion !== "habilitado") return Response.json({ error: "El grupo no está en estado 'habilitado'." }, { status: 409 });
    const sello = await selloDeGrupo(db(), g.id);
    if (!sello || sello.emisor === issuer) {
      return Response.json({ error: "Este sello lo emitió el emisor actual: revócalo en la red firmando con su wallet." }, { status: 409 });
    }
    const client = await db().connect();
    try {
      await registrarRevocacion(client, { grupoId: g.id, revocadoPor: u.id, motivo, txHash: null, soloEnRenova: true });
    } finally {
      client.release();
    }
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: mensajeSeguro("habilitacion/revocacion/local", e, "Error al revocar el sello.", ErrorSello, ErrorHabilitacion) }, { status: 400 });
  }
}
