import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { conConexion } from "@/lib/dominio/campanas-db";
import { ErrorCancelacion, walletOpcional } from "@/lib/dominio/cancelacion";
import { ErrorEscrow, armarDeployEscrow, cargarCampanaEscrow } from "@/lib/dominio/escrow";
import { deployMultiReleaseEscrow } from "@/lib/trustless/client";
import { esUUID, respuestaGenerica } from "@/lib/trustless/enviar";

// RS: arma el XDR sin firmar que despliega el escrow multi-release de la campaña.
export async function POST(req: Request) {
  await connection();
  const u = await requireRole("rs");
  const body = await req.json().catch(() => ({}));
  const campanaId = body?.campanaId;
  if (!esUUID(campanaId))
    return Response.json({ error: "Solicitud inválida." }, { status: 400 });
  if (!process.env.TRUSTLESS_API_KEY?.trim())
    return Response.json({ error: "Trustless Work no está configurado." }, { status: 503 });
  try {
    const c = await conConexion((e) => cargarCampanaEscrow(e, campanaId));
    if (c.escrowId) return Response.json({ yaCreado: true });
    const disputas = walletOpcional("RENOVA_WALLET_DISPUTAS", process.env.RENOVA_WALLET_DISPUTAS, c.grupoWallet);
    const tx = await deployMultiReleaseEscrow(armarDeployEscrow(c, u.wallet, disputas));
    return Response.json({ xdr: tx.xdr });
  } catch (e) {
    if (e instanceof ErrorEscrow) return Response.json({ error: e.message }, { status: 409 });
    if (e instanceof ErrorCancelacion) return Response.json({ error: e.message }, { status: 503 });
    return respuestaGenerica("escrow/crear/preparar", e);
  }
}
