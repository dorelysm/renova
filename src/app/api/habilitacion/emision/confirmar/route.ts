import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { ErrorHabilitacion, grupoPorId, registrarEmision, registrarReemision } from "@/lib/dominio/habilitacion";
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
    const g = typeof body?.grupoId === "string" ? await grupoPorId(db(), body.grupoId) : null;
    if (!g) return Response.json({ error: "Grupo no encontrado." }, { status: 404 });
    const reemitir = body?.reemitir === true;
    if (!reemitir && g.estado_habilitacion === "habilitado") return Response.json({ ok: true, yaHabilitado: true });
    if (g.estado_habilitacion !== (reemitir ? "habilitado" : "listo")) {
      return Response.json({ error: `El grupo no está en estado '${reemitir ? "habilitado" : "listo"}'.` }, { status: 409 });
    }
    validarXdrFirmado(body?.xdr, "emision", { fuente: u.wallet, issuer, grupoWallet: g.wallet });
    const r = await enviarTransaccion(body.xdr);
    try {
      const client = await db().connect();
      try {
        if (reemitir) await registrarReemision(client, { grupoId: g.id, reemitidoPor: u.id, emisor: issuer, txHash: r.hash });
        else await registrarEmision(client, { grupoId: g.id, aprobadoPor: u.id, emisor: issuer, txHash: r.hash });
      } finally {
        client.release();
      }
    } catch (e) {
      // La red ya la aceptó: hay que decirlo y dar el hash.
      const motivo = mensajeSeguro("habilitacion/emision/confirmar", e, "Error al guardar.", ErrorHabilitacion);
      return Response.json({ error: `La transacción se envió a la red (hash ${r.hash}), pero no se pudo registrar en Renova. ${motivo}`, hash: r.hash }, { status: 500 });
    }
    return Response.json({ ok: true, hash: r.hash });
  } catch (e) {
    return Response.json({ error: mensajeSeguro("habilitacion/emision/confirmar", e, "Error al emitir el sello.", ErrorSello, ErrorHabilitacion) }, { status: 400 });
  }
}
