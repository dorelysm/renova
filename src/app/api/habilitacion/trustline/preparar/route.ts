import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { grupoDeUsuario } from "@/lib/dominio/habilitacion";
import { ErrorSello, buildTrustlineGrupo, getIssuer } from "@/lib/stellar/sello";
import { mensajeSeguro } from "@/lib/errores";

export async function POST() {
  await connection();
  const u = await requireRole("grupo");
  try {
    const g = await grupoDeUsuario(db(), u.id);
    if (!g) return Response.json({ error: "No tienes un grupo registrado." }, { status: 404 });
    if (!["listo", "habilitado"].includes(g.estado_habilitacion)) {
      return Response.json({ error: "Tu grupo aún no está listo para activar el sello." }, { status: 409 });
    }
    const xdr = await buildTrustlineGrupo(u.wallet, getIssuer());
    return Response.json({ xdr });
  } catch (e) {
    return Response.json({ error: mensajeSeguro("habilitacion/trustline/preparar", e, "Error al preparar la transacción.", ErrorSello) }, { status: 502 });
  }
}
