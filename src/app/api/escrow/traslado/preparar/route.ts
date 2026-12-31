import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { tieneEscrowReal } from "@/lib/comision";
import { ErrorCancelacion, firmanteDelPaso } from "@/lib/dominio/cancelacion";
import { ErrorXdr, stroopsAMonto, validarXdrTraslado } from "@/lib/stellar/xdr-escrow";
import { disputeMilestone, resolveMilestoneDispute, withdrawRemainingFunds } from "@/lib/trustless/client";
import { esUUID, respuestaGenerica } from "@/lib/trustless/enviar";
import { campanaTraslado, leerTraslado, sincronizarTraslados } from "@/lib/trustless/traslado";

// RS o grupo: arma el XDR sin firmar del siguiente paso para trasladar lo no liberado de una campaña cancelada.
// El paso, el monto y el destino salen del escrow en la red; el cliente no los elige.
export async function POST(req: Request) {
  await connection();
  const u = await requireRole("rs", "grupo");
  const body = await req.json().catch(() => ({}));
  if (!esUUID(body?.campanaId)) return Response.json({ error: "Solicitud inválida." }, { status: 400 });
  try {
    const c = await campanaTraslado(body.campanaId);
    if (!c || (u.rol === "grupo" && c.grupoUsuarioId !== u.id)) return Response.json({ error: "Campaña no encontrada." }, { status: 404 });
    if (c.estado !== "cancelada") throw new ErrorCancelacion("La campaña no está cancelada.");
    if (!tieneEscrowReal(c.escrowId)) throw new ErrorCancelacion("La campaña no tiene un escrow real: no hay fondos que trasladar.");
    await sincronizarTraslados(c);
    // «Revisar en la red»: basta con sincronizar, le toque a quien le toque el siguiente paso.
    if (body.soloRevisar === true) return Response.json({ ok: true, nada: true });
    const { roles, fondo, paso } = await leerTraslado(c);
    if (paso.tipo === "terminado") return Response.json({ ok: true, nada: true });
    const firmante = firmanteDelPaso(paso.tipo, u, roles, c.grupoUsuarioId);
    const contractId = c.escrowId!;
    const distributions = [{ address: fondo, amount: Number(stroopsAMonto(paso.montoStroops)) }];
    const tx = paso.tipo === "disputar"
      ? await disputeMilestone({ contractId, milestoneIndex: paso.indice, signer: firmante })
      : paso.tipo === "resolver"
        ? await resolveMilestoneDispute({ contractId, milestoneIndex: paso.indice, disputeResolver: firmante, distributions })
        : await withdrawRemainingFunds({ contractId, disputeResolver: firmante, distributions });
    // Lo que devuelve el proveedor se comprueba antes de pedir la firma.
    const x = validarXdrTraslado(tx.xdr, { paso: paso.tipo, fuente: firmante, escrowId: contractId, destino: fondo, sinFirma: true });
    if (x.indice !== paso.indice || (paso.tipo !== "disputar" && x.montoStroops !== paso.montoStroops)) {
      throw new ErrorXdr("La transacción preparada no corresponde al siguiente paso.");
    }
    return Response.json({ xdr: tx.xdr, paso: paso.tipo });
  } catch (e) {
    if (e instanceof ErrorCancelacion) return Response.json({ error: e.message }, { status: 409 });
    return respuestaGenerica("escrow/traslado/preparar", e);
  }
}
