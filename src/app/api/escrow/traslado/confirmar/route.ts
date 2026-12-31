import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { tieneEscrowReal } from "@/lib/comision";
import { conConexion } from "@/lib/dominio/campanas-db";
import { ErrorCancelacion, cerrarIntento, firmanteDelPaso, registrarIntento, yaRegistrado, type Intento, type PasoTraslado } from "@/lib/dominio/cancelacion";
import { ErrorXdr, validarXdrTraslado } from "@/lib/stellar/xdr-escrow";
import { enviarFirmada, esUUID, respuestaGenerica } from "@/lib/trustless/enviar";
import { estadoTransaccion } from "@/lib/trustless/horizon";
import { campanaTraslado, leerTraslado, registrarEnRed } from "@/lib/trustless/traslado";

const PASOS: PasoTraslado[] = ["disputar", "resolver", "retirar"];
const PENDIENTE = "No pudimos confirmar la transacción todavía. Espera unos segundos y usa el botón de nuevo: primero se revisa la red.";

// RS o grupo: valida el XDR firmado, lo envía y registra el paso solo cuando la red lo confirma. Idempotente.
export async function POST(req: Request) {
  await connection();
  const u = await requireRole("rs", "grupo");
  const body = await req.json().catch(() => ({}));
  const paso = PASOS.find((p) => p === body?.paso);
  if (!esUUID(body?.campanaId) || !paso) return Response.json({ error: "Solicitud inválida." }, { status: 400 });
  try {
    const c = await campanaTraslado(body.campanaId);
    if (!c || (u.rol === "grupo" && c.grupoUsuarioId !== u.id)) return Response.json({ error: "Campaña no encontrada." }, { status: 404 });
    if (c.estado !== "cancelada") throw new ErrorCancelacion("La campaña no está cancelada.");
    if (!tieneEscrowReal(c.escrowId)) throw new ErrorCancelacion("La campaña no tiene un escrow real: no hay fondos que trasladar.");
    const estado = await leerTraslado(c);
    const fuente = firmanteDelPaso(paso, u, estado.roles, c.grupoUsuarioId);
    const opciones = { paso, fuente, escrowId: c.escrowId!, destino: estado.fondo };
    const x = validarXdrTraslado(body.xdr, { ...opciones, sinVigencia: true });
    if (await conConexion((db) => yaRegistrado(db, c.id, x.hash))) return Response.json({ ok: true, hash: x.hash, yaHecho: true });
    const intento: Intento = { paso, indice: x.indice, destino: paso === "disputar" ? null : estado.fondo, hash: x.hash, usuarioId: u.id };

    // Si ya está en la red (reintento) solo se registra; si no, debe coincidir con el siguiente paso antes de enviar.
    if ((await estadoTransaccion(x.hash)) !== "exitosa") {
      validarXdrTraslado(body.xdr, opciones);
      const s = estado.paso;
      if (s.tipo === "terminado" || s.tipo !== paso || s.indice !== x.indice || (paso !== "disputar" && s.montoStroops !== x.montoStroops)) {
        throw new ErrorCancelacion("El estado del escrow cambió; vuelve a intentarlo.");
      }
      const nuevo = await conConexion((db) => registrarIntento(db, c.id, intento));
      const envio = await enviarFirmada(body.xdr, x.hash, !nuevo);
      if (envio === "rechazada") {
        await conConexion((db) => cerrarIntento(db, "campana", c.id, x.hash, u.id));
        return Response.json({ error: "La red rechazó la transacción. No se trasladó nada." }, { status: 502 });
      }
      if (envio !== "enviada") return Response.json({ error: PENDIENTE, reintentar: envio === "incierta" }, { status: 502 });
    } else {
      await conConexion((db) => registrarIntento(db, c.id, intento));
    }
    if (!(await registrarEnRed(c, intento))) return Response.json({ error: PENDIENTE, reintentar: true }, { status: 502 });
    return Response.json({ ok: true, hash: x.hash });
  } catch (e) {
    if (e instanceof ErrorCancelacion) return Response.json({ error: e.message }, { status: 409 });
    if (e instanceof ErrorXdr) return Response.json({ error: e.message }, { status: 400 });
    return respuestaGenerica("escrow/traslado/confirmar", e);
  }
}
