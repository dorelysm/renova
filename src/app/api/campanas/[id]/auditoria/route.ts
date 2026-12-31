import { connection } from "next/server";
import { ipDe, permitirPeticion } from "@/lib/auth/seguridad";
import { db } from "@/lib/db";
import { compararAuditoria, type Auditoria, type EntradaAuditoria } from "@/lib/dominio/auditoria";
import { transparenciaCampana } from "@/lib/dominio/transparencia";
import { leerRed } from "@/lib/stellar/auditoria-red";

// Auditoría pública en la red de una campaña: compara su transparencia con Stellar testnet.
// Solo datos públicos. Caché en memoria de 30 s por campaña y límite de peticiones por IP.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TTL_MS = 30_000;
const cache = new Map<string, { hasta: number; datos: Auditoria & { consultadoEn: string } }>();

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await ctx.params;
  if (!UUID.test(id)) return Response.json({ error: "Campaña inválida." }, { status: 400 });
  const permitido = await permitirPeticion(db(), `auditoria:${ipDe(req.headers)}`, 20, 60).catch((e) => {
    console.error("[limite] auditoria:", e instanceof Error ? e.message : e);
    return true;
  });
  if (!permitido) return Response.json({ error: "Demasiadas consultas. Espera un minuto." }, { status: 429, headers: { "Retry-After": "60" } });

  const hit = cache.get(id);
  if (hit && hit.hasta > Date.now()) return Response.json(hit.datos);

  const t = await transparenciaCampana(db(), id);
  if (!t) return Response.json({ error: "Campaña no encontrada." }, { status: 404 });
  const entrada: EntradaAuditoria = {
    escrowId: t.escrowId, moneda: t.moneda, recibido: t.recibido, liberado: t.liberado,
    aportes: t.aportes.map((a) => ({ monto: a.monto, txHash: a.txHash })),
    traslados: t.traslados.map((x) => ({ monto: x.monto, txHash: x.txHash })),
    hitos: t.hitos.map((h) => ({ orden: h.orden, estado: h.estado, monto: h.monto, releaseTxHash: h.releaseTxHash })),
  };
  try {
    // La wallet del grupo solo se usa para leer la red: no sale en la respuesta.
    const grupo = await db().query("SELECT u.wallet FROM campana c JOIN grupo g ON g.id = c.grupo_id JOIN usuario u ON u.id = g.usuario_id WHERE c.id = $1", [id]);
    const datos = { ...compararAuditoria(entrada, await leerRed(entrada, grupo.rows[0]?.wallet ?? null)), consultadoEn: new Date().toISOString() };
    if (cache.size > 200) cache.clear();
    cache.set(id, { hasta: Date.now() + TTL_MS, datos });
    return Response.json(datos);
  } catch (e) {
    console.error("[auditoria] fallo:", e instanceof Error ? e.message : String(e));
    return Response.json({ error: "No se pudo consultar la red ahora. Intenta de nuevo." }, { status: 502 });
  }
}
