import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { conConexion } from "@/lib/dominio/campanas-db";
import {
  ACCION_APROBAR, ErrorLiberacion, accionRegistrada, datosHitoEscrow, registrarIntentoLiberacion, registrarLiberacion, registrarPaso, verificarAprobable, verificarLiberable,
} from "@/lib/dominio/liberacion";
import { validarXdrEscrow } from "@/lib/dominio/liberacion-xdr";
import { cerrarIntento } from "@/lib/dominio/cancelacion";
import { ErrorXdr } from "@/lib/stellar/xdr-escrow";
import { enviarFirmada, esUUID, respuestaGenerica } from "@/lib/trustless/enviar";
import { estadoTransaccion } from "@/lib/trustless/horizon";

// RS: valida el XDR firmado, lo envía y registra el paso; tras 'liberar' marca el hito (y la campaña si era el último).
export async function POST(req: Request) {
  await connection();
  const u = await requireRole("rs");
  const body = await req.json().catch(() => ({}));
  if (!esUUID(body?.hitoId) || (body.paso !== "aprobar" && body.paso !== "liberar")) {
    return Response.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  const hitoId: string = body.hitoId;
  const paso: "aprobar" | "liberar" = body.paso;
  try {
    const previo = await conConexion(async (db) => {
      const h = (await db.query("SELECT estado FROM hito WHERE id = $1", [hitoId])).rows[0];
      if (h?.estado === "liberado") return { estado: "liberado" as const };
      if (paso === "liberar" && h) {
        const c = await datosHitoEscrow(db, hitoId);
        if (c.campanaEstado === "cancelada" && c.escrowId) return { estado: "cancelada" as const, d: c };
      }
      const d = paso === "aprobar" ? await verificarAprobable(db, hitoId) : await verificarLiberable(db, hitoId);
      if (paso === "aprobar" && (await accionRegistrada(db, hitoId, ACCION_APROBAR))) return { estado: "hecho" as const };
      return { estado: "pendiente" as const, d };
    });
    if (previo.estado === "liberado") return Response.json({ ok: true, yaLiberado: true });
    if (previo.estado === "hecho") return Response.json({ ok: true, yaHecho: true });
    // Campaña cancelada: nunca se envía; solo se registra una liberación que ya entró en la red.
    if (previo.estado === "cancelada") {
      const hecha = validarXdrEscrow(body.xdr, u.wallet, { escrowId: previo.d.escrowId!, paso, indice: previo.d.indice, sinVigencia: true });
      if ((await estadoTransaccion(hecha)) !== "exitosa") {
        return Response.json({ error: "La campaña está cancelada; ya no se liberan fondos." }, { status: 409 });
      }
      await conConexion((db) => registrarLiberacion(db, hitoId, hecha, u.id));
      return Response.json({ ok: true, hash: hecha });
    }
    const hash = validarXdrEscrow(body.xdr, u.wallet, { escrowId: previo.d.escrowId!, paso, indice: previo.d.indice });
    // Idempotente: si el envío falla pero Horizon ya tiene la transacción, se registra el paso igualmente.
    // La liberación deja su hash antes de enviarse (y se vuelve a exigir el estado bajo bloqueo).
    const nuevo = paso === "liberar" ? await conConexion((db) => registrarIntentoLiberacion(db, hitoId, hash, u.id)) : true;
    const envio = await enviarFirmada(body.xdr, hash, !nuevo);
    if (envio === "rechazada" && paso === "liberar") await conConexion((db) => cerrarIntento(db, "hito", hitoId, hash, u.id));
    if (envio !== "enviada") {
      return Response.json({ error: "No se pudo confirmar la transacción en la red. Intenta de nuevo.", reintentar: envio === "incierta" }, { status: 502 });
    }
    if (paso === "aprobar") {
      await conConexion((db) => registrarPaso(db, hitoId, ACCION_APROBAR, hash, u.id));
      return Response.json({ ok: true, hash });
    }
    const r = await conConexion((db) => registrarLiberacion(db, hitoId, hash, u.id));
    return Response.json({ ok: true, hash, campanaCompletada: r.campanaCompletada });
  } catch (e) {
    if (e instanceof ErrorLiberacion) return Response.json({ error: e.message }, { status: 409 });
    if (e instanceof ErrorXdr) return Response.json({ error: e.message }, { status: 400 });
    return respuestaGenerica("escrow/hito/liberar/confirmar", e);
  }
}
