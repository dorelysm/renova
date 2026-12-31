import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { ErrorHabilitacion, grupoPorId, registrarRevocacion, selloDeGrupo } from "@/lib/dominio/habilitacion";
import { validarXdrFirmado } from "@/lib/dominio/habilitacion-stellar";
import { ErrorSello, enviarTransaccion, getIssuer } from "@/lib/stellar/sello";
import { mensajeSeguro } from "@/lib/errores";

export async function POST(req: Request) {
  await connection();
  const u = await requireRole("rs");
  const body = await req.json().catch(() => ({}));
  try {
    const issuer = getIssuer();
    if (u.wallet !== issuer) return Response.json({ error: "Tu wallet no es la del emisor del sello." }, { status: 403 });
    const motivo = typeof body?.motivo === "string" ? body.motivo.trim() : "";
    if (motivo.length < 5 || motivo.length > 300) {
      return Response.json({ error: "El motivo es obligatorio (5 a 300 caracteres)." }, { status: 400 });
    }
    const g = typeof body?.grupoId === "string" ? await grupoPorId(db(), body.grupoId) : null;
    if (!g) return Response.json({ error: "Grupo no encontrado." }, { status: 404 });
    if (g.estado_habilitacion === "revocado") return Response.json({ ok: true, yaRevocado: true });
    if (g.estado_habilitacion !== "habilitado") return Response.json({ error: "El grupo no está en estado 'habilitado'." }, { status: 409 });
    const sello = await selloDeGrupo(db(), g.id);
    if (sello && sello.emisor !== issuer) {
      return Response.json({ error: "Este sello lo emitió otra wallet, no la del emisor actual: no se puede revocar en la red con tu firma." }, { status: 409 });
    }
    validarXdrFirmado(body?.xdr, "revocacion", { fuente: u.wallet, issuer, grupoWallet: g.wallet });
    const r = await enviarTransaccion(body.xdr);
    const client = await db().connect();
    try {
      await registrarRevocacion(client, { grupoId: g.id, revocadoPor: u.id, motivo, txHash: r.hash });
    } finally {
      client.release();
    }
    return Response.json({ ok: true, hash: r.hash });
  } catch (e) {
    return Response.json({ error: mensajeSeguro("habilitacion/revocacion/confirmar", e, "Error al revocar el sello.", ErrorSello, ErrorHabilitacion) }, { status: 400 });
  }
}
