import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { grupoPorId, selloDeGrupo } from "@/lib/dominio/habilitacion";
import { tieneTrustline } from "@/lib/dominio/habilitacion-stellar";
import { ErrorSello, buildEmitirSello, getIssuer, verificarSello } from "@/lib/stellar/sello";
import { mensajeSeguro } from "@/lib/errores";

export async function POST(req: Request) {
  await connection();
  const u = await requireRole("rs");
  const body = await req.json().catch(() => ({}));
  try {
    const issuer = getIssuer();
    if (u.wallet !== issuer) return Response.json({ error: "Tu wallet no es la del emisor del sello." }, { status: 403 });
    const g = typeof body?.grupoId === "string" ? await grupoPorId(db(), body.grupoId) : null;
    if (!g) return Response.json({ error: "Grupo no encontrado." }, { status: 404 });
    const reemitir = body?.reemitir === true;
    if (g.estado_habilitacion !== (reemitir ? "habilitado" : "listo")) {
      return Response.json({ error: `El grupo no está en estado '${reemitir ? "habilitado" : "listo"}'.` }, { status: 409 });
    }
    if (reemitir) {
      const sello = await selloDeGrupo(db(), g.id);
      if (sello?.emisor === issuer && (await verificarSello(g.wallet, issuer)).vigente) {
        return Response.json({ error: "El sello ya figura vigente con el emisor actual." }, { status: 409 });
      }
    }
    if (!(await tieneTrustline(g.wallet, issuer))) {
      return Response.json({ error: "El grupo aún no activó su sello." }, { status: 409 });
    }
    return Response.json({ xdr: await buildEmitirSello(issuer, g.wallet) });
  } catch (e) {
    return Response.json({ error: mensajeSeguro("habilitacion/emision/preparar", e, "Error al preparar la emisión.", ErrorSello) }, { status: 502 });
  }
}
