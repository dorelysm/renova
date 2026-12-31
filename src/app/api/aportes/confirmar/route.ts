import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { conConexion } from "@/lib/dominio/campanas-db";
import { donadorDeUsuario } from "@/lib/dominio/donadores";
import { ErrorAporte, aportePorHash, confirmarAporte, marcarAporteFallido, registrarAceptacionFondo, reservarAporte } from "@/lib/dominio/donaciones";
import { ErrorXdr, montoAStroops, stroopsAMonto } from "@/lib/stellar/xdr-escrow";
import { enviarFirmada, esUUID, respuestaGenerica } from "@/lib/trustless/enviar";
import { estadoTransaccion, verificarTransferencia } from "@/lib/trustless/horizon";
import { decimalAStroops } from "@/lib/trustless/transferencia";
import { validarXdrAporte } from "../validar";

const REINTENTAR = "No pudimos confirmar tu aporte todavía. Usa «Reintentar registro»: no se cobrará dos veces.";

export async function POST(req: Request) {
  await connection();
  const u = await requireRole("donador");
  const body = await req.json().catch(() => ({}));
  try {
    const d = await donadorDeUsuario(db(), u.id);
    if (!d || d.estado !== "verificado") return Response.json({ error: "Tu cuenta aún no está verificada para donar." }, { status: 403 });
    const campanaId = esUUID(body?.campanaId) ? body.campanaId : null;
    if (!campanaId) return Response.json({ error: "Campaña no válida." }, { status: 400 });
    const c = (await db().query("SELECT escrow_id FROM campana WHERE id = $1", [campanaId])).rows[0];
    if (body?.aceptaFondoRS !== true) return Response.json({ error: "Debes aceptar la condición sobre los fondos no liberados." }, { status: 400 });
    if (!c) return Response.json({ error: "Campaña no encontrada." }, { status: 404 });
    if (!c.escrow_id) return Response.json({ error: "La campaña aún no tiene escrow." }, { status: 409 });
    const anonimo = body?.anonimo === true;

    // 1) Validar el contenido del XDR; el monto que se guarda es el hallado en el XDR (no el del cuerpo).
    const esperado = montoAStroops(body?.monto);
    const x = validarXdrAporte(body?.signedXdr, u.wallet, c.escrow_id, esperado);
    if (x.amountStroops === undefined) throw new ErrorXdr("No se pudo leer el monto de la transacción.");
    const monto = stroopsAMonto(x.amountStroops);
    if (x.amountStroops !== esperado) throw new ErrorXdr("El monto de la transacción no coincide con el indicado.");
    const txHash = x.hash;

    // 2) Reservar como 'pendiente' ANTES de enviar (bajo bloqueo de la campaña).
    const r = await conConexion((e) => reservarAporte(e, { campanaId, donadorId: d.id, monto, txHash, anonimo }));
    await conConexion((e) => registrarAceptacionFondo(e, r.id, u.id));
    if (r.estado === "confirmado") return Response.json({ ok: true, hash: txHash, repetido: true });

    const rechazada = async () => {
      await conConexion((e) => marcarAporteFallido(e, txHash));
      return Response.json({ error: "La red rechazó la transacción. No se registró el aporte." }, { status: 502 });
    };
    const reintentar = () => Response.json({ error: REINTENTAR, reintentar: true }, { status: 502 });

    // 3) Si ya está en la red no se reenvía; si no, enviar (si falla, Horizon decide si en realidad quedó).
    if ((await estadoTransaccion(txHash)) !== "exitosa") {
      // Se vuelve a mirar justo antes de enviar: a una campaña cancelada no se le manda dinero.
      const actual = (await db().query("SELECT estado FROM campana WHERE id = $1", [campanaId])).rows[0];
      if (actual?.estado === "cancelada") {
        // Un primer intento nunca salió; uno previo pudo salir y lo resuelve la reconciliación.
        if (!r.previo) await conConexion((e) => marcarAporteFallido(e, txHash));
        return Response.json({ error: "La campaña fue cancelada; no se envió el aporte." }, { status: 409 });
      }
      const envio = await enviarFirmada(body.signedXdr, txHash, r.previo);
      if (envio === "rechazada") return rechazada();
      if (envio === "incierta") return reintentar();
    }

    // 4) Verificar en la red que se transfirió exactamente el monto registrado (el que se va a confirmar).
    const fila = await conConexion((e) => aportePorHash(e, txHash));
    const montoStroops = decimalAStroops(String(fila?.monto_usdc));
    if (montoStroops === null) throw new Error("El aporte reservado no tiene un monto legible.");
    const red = await verificarTransferencia(txHash, { donante: u.wallet, contrato: c.escrow_id, montoStroops });
    if (red === "fallida") return rechazada();
    if (red === "no_visible") return reintentar();
    if (red === "monto_distinto") {
      console.error(`[aportes/confirmar] la transferencia en la red no coincide con el aporte: ${txHash}`);
      return Response.json({ error: "La transferencia en la red no coincide con el aporte. No se confirmó: RS debe revisarlo." }, { status: 409 });
    }

    // 5) Confirmar (y pasar a en_ejecucion si se alcanzó la meta) bajo el mismo bloqueo.
    const a = await conConexion((e) => confirmarAporte(e, txHash));
    return Response.json({ ok: true, hash: txHash, repetido: a.repetido, metaAlcanzada: a.metaAlcanzada });
  } catch (e) {
    if (e instanceof ErrorAporte) return Response.json({ error: e.message }, { status: 409 });
    if (e instanceof ErrorXdr) return Response.json({ error: e.message }, { status: 400 });
    return respuestaGenerica("aportes/confirmar", e, 500);
  }
}
