import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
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
    validarXdrFirmado(body?.xdr, "configurar", { fuente: u.wallet, issuer });
    const r = await enviarTransaccion(body.xdr);
    return Response.json({ ok: true, hash: r.hash });
  } catch (e) {
    return Response.json({ error: mensajeSeguro("habilitacion/configurar/confirmar", e, "Error al enviar la transacción.", ErrorSello) }, { status: 400 });
  }
}
