import { connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { conConexion } from "@/lib/dominio/campanas-db";
import { reconciliarPendientes, type DatosPendiente, type EstadoRed } from "@/lib/dominio/donaciones";
import { estadoTransaccion, verificarTransferencia } from "@/lib/trustless/horizon";
import { decimalAStroops } from "@/lib/trustless/transferencia";
import { respuestaGenerica } from "@/lib/trustless/enviar";

// Solo es "exitosa" si además la transferencia coincide. Un problema al leer la red nunca da "no_encontrada".
async function consultar(hash: string, d: DatosPendiente): Promise<EstadoRed> {
  const estado = await estadoTransaccion(hash);
  if (estado !== "exitosa") return estado;
  const montoStroops = decimalAStroops(d.monto);
  if (!d.wallet || !d.escrowId || montoStroops === null) return "desconocido";
  const r = await verificarTransferencia(hash, { donante: d.wallet, contrato: d.escrowId, montoStroops }, 1);
  if (r === "coincide") return "exitosa";
  return r === "no_visible" ? "desconocido" : r;
}

// RS/admin: reconcilia aportes 'pendiente' (>2 min) con Horizon. Idempotente; puede llamarse a mano o por un cron.
export async function POST() {
  await connection();
  await requireRole("rs");
  try {
    const r = await conConexion((e) => reconciliarPendientes(e, consultar));
    return Response.json({ ok: true, ...r });
  } catch (e) {
    return respuestaGenerica("aportes/reconciliar", e, 500);
  }
}
