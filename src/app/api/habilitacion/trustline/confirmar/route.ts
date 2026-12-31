import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { grupoDeUsuario } from "@/lib/dominio/habilitacion";
import { validarXdrFirmado } from "@/lib/dominio/habilitacion-stellar";
import { ErrorSello, enviarTransaccion, getIssuer } from "@/lib/stellar/sello";
import { mensajeSeguro } from "@/lib/errores";

export async function POST(req: Request) {
  await connection();
  const u = await requireRole("grupo");
  const body = await req.json().catch(() => ({}));
  try {
    const g = await grupoDeUsuario(db(), u.id);
    if (!g || !["listo", "habilitado"].includes(g.estado_habilitacion)) {
      return Response.json({ error: "Tu grupo no puede activar el sello todavía." }, { status: 409 });
    }
    validarXdrFirmado(body?.xdr, "trustline", { fuente: u.wallet, issuer: getIssuer() });
    const r = await enviarTransaccion(body.xdr);
    return Response.json({ ok: true, hash: r.hash });
  } catch (e) {
    return Response.json({ error: mensajeSeguro("habilitacion/trustline/confirmar", e, "Error al enviar la transacción.", ErrorSello) }, { status: 400 });
  }
}
