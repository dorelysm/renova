import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { grupoPorId, selloDeGrupo } from "@/lib/dominio/habilitacion";
import { ErrorSello, buildRevocarSello, getIssuer } from "@/lib/stellar/sello";
import { mensajeSeguro } from "@/lib/errores";

function motivoValido(m: unknown): m is string {
  return typeof m === "string" && m.trim().length >= 5 && m.trim().length <= 300;
}

export async function POST(req: Request) {
  await connection();
  const u = await requireRole("rs");
  const body = await req.json().catch(() => ({}));
  try {
    const issuer = getIssuer();
    if (u.wallet !== issuer) return Response.json({ error: "Tu wallet no es la del emisor del sello." }, { status: 403 });
    if (!motivoValido(body?.motivo)) {
      return Response.json({ error: "El motivo es obligatorio (5 a 300 caracteres)." }, { status: 400 });
    }
    const g = typeof body?.grupoId === "string" ? await grupoPorId(db(), body.grupoId) : null;
    if (!g) return Response.json({ error: "Grupo no encontrado." }, { status: 404 });
    if (g.estado_habilitacion !== "habilitado") {
      return Response.json({ error: "El grupo no está en estado 'habilitado'." }, { status: 409 });
    }
    const sello = await selloDeGrupo(db(), g.id);
    if (sello && sello.emisor !== issuer) {
      return Response.json({ error: "Este sello lo emitió otra wallet, no la del emisor actual: no se puede revocar en la red con tu firma. Usa «Revocar solo en Renova» o reemítelo con el emisor actual." }, { status: 409 });
    }
    return Response.json({ xdr: await buildRevocarSello(issuer, g.wallet) });
  } catch (e) {
    return Response.json({ error: mensajeSeguro("habilitacion/revocacion/preparar", e, "Error al preparar la revocación.", ErrorSello) }, { status: 502 });
  }
}
