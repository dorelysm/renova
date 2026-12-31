import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { ErrorSello, buildConfigurarEmisor, getIssuer } from "@/lib/stellar/sello";
import { mensajeSeguro } from "@/lib/errores";

export async function POST() {
  await connection();
  const u = await requireRole("rs");
  try {
    const issuer = getIssuer();
    if (u.wallet !== issuer) {
      return Response.json({ error: "Tu wallet no es la del emisor del sello." }, { status: 403 });
    }
    // null = el emisor ya está configurado
    return Response.json({ xdr: await buildConfigurarEmisor(issuer) });
  } catch (e) {
    return Response.json({ error: mensajeSeguro("habilitacion/configurar/preparar", e, "Error al preparar la transacción.", ErrorSello) }, { status: 502 });
  }
}
