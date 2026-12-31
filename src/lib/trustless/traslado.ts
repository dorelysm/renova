// Traslado de lo no liberado al Fondo de RS (servidor): lee el escrow en la red y registra lo ya confirmado.
// Ninguna función se llama con escrows simulados (ver `tieneEscrowReal`) y no hay conexión de BD abierta durante la red.
import { conConexion } from "@/lib/dominio/campanas-db";
import {
  ErrorCancelacion, cerrarIntento, intentosPendientes, pasosConfirmados, registrarDisputa, registrarTraslado, siguientePaso,
  walletOpcional, type Intento, type RolesEscrow, type SiguientePaso,
} from "@/lib/dominio/cancelacion";
import { intentosLiberacion, registrarLiberacion } from "@/lib/dominio/liberacion";
import { leerSaldoStroops } from "@/lib/stellar/auditoria-red";
import { stroopsAMonto } from "@/lib/stellar/xdr-escrow";
import { getEscrow } from "./client";
import { estadoTransaccion, leerSalidaEscrow } from "./horizon";

export type CampanaTraslado = { id: string; estado: string; escrowId: string | null; grupoUsuarioId: string };

export async function campanaTraslado(campanaId: string): Promise<CampanaTraslado | null> {
  const r = await conConexion((db) => db.query(
    "SELECT c.id, c.estado, c.escrow_id, g.usuario_id FROM campana c JOIN grupo g ON g.id = c.grupo_id WHERE c.id = $1", [campanaId],
  ));
  const f = r.rows[0];
  return f ? { id: f.id, estado: f.estado, escrowId: f.escrow_id ?? null, grupoUsuarioId: f.usuario_id } : null;
}

export type EstadoTraslado = { roles: RolesEscrow; fondo: string; saldoStroops: bigint; paso: SiguientePaso };

/** Estado del escrow en la red y siguiente paso. */
export async function leerTraslado(c: CampanaTraslado): Promise<EstadoTraslado> {
  const escrowId = c.escrowId!;
  const [escrow, saldoStroops, hechos] = await Promise.all([
    getEscrow(escrowId, true),
    leerSaldoStroops(escrowId),
    conConexion((db) => pasosConfirmados(db, c.id)),
  ]);
  const { platformAddress, serviceProvider, disputeResolver } = escrow?.roles ?? {};
  if (!escrow || !platformAddress || !serviceProvider || !disputeResolver) throw new ErrorCancelacion("No se pudo leer el escrow en la red. Intenta de nuevo.");
  if (saldoStroops === null) throw new ErrorCancelacion("No se pudo leer el saldo del escrow en la red. Intenta de nuevo.");
  const hitos = escrow.milestones.map((m, i) => {
    const monto = Math.round(Number(m.amount) * 1e7);
    if (!Number.isSafeInteger(monto) || monto <= 0) throw new ErrorCancelacion("No se pudieron leer los montos del escrow.");
    // El indexador puede ir atrasado: también cuenta lo que la plataforma ya confirmó.
    return {
      montoStroops: BigInt(monto),
      liberado: Boolean(m.flags?.released) || hechos.liberados.has(i),
      resuelto: Boolean(m.flags?.resolved) || hechos.resueltos.has(i),
      disputado: Boolean(m.flags?.disputed) || hechos.disputados.has(i),
    };
  });
  return {
    roles: { platformAddress, serviceProvider, disputeResolver },
    fondo: walletOpcional("RENOVA_WALLET_FONDO", process.env.RENOVA_WALLET_FONDO, serviceProvider) ?? disputeResolver,
    saldoStroops,
    paso: siguientePaso(hitos, saldoStroops),
  };
}

/** Registra un paso firmado solo si la red lo muestra exitoso. false si aún no se puede confirmar. */
export async function registrarEnRed(c: CampanaTraslado, i: Intento, intentos = 4): Promise<boolean> {
  if (i.paso === "disputar") {
    for (let n = 0; n < intentos; n++) {
      if (n > 0) await new Promise((ok) => setTimeout(ok, 1500));
      if ((await estadoTransaccion(i.hash)) === "exitosa") {
        await conConexion((db) => registrarDisputa(db, c.id, i.indice!, i.hash, i.usuarioId));
        return true;
      }
    }
    return false;
  }
  const salido = await leerSalidaEscrow(i.hash, c.escrowId!, i.destino!, intentos);
  if (salido === null) return false;
  await conConexion((db) => registrarTraslado(db, {
    campanaId: c.id, hitoIndex: i.indice, monto: stroopsAMonto(salido), destino: i.destino!, txHash: i.hash, usuarioId: i.usuarioId,
  }));
  return true;
}

/**
 * Recupera lo que se envió pero no se alcanzó a guardar (liberaciones y traslados) y cierra lo que la red rechazó o
 * venció sin aparecer.
 */
export async function sincronizarTraslados(c: CampanaTraslado): Promise<void> {
  for (const i of await conConexion((db) => intentosLiberacion(db, c.id))) {
    const est = await estadoTransaccion(i.hash);
    if (est === "exitosa") await conConexion((db) => registrarLiberacion(db, i.hitoId, i.hash, i.usuarioId));
    else if (est === "fallida" || (est === "no_encontrada" && i.vencido)) {
      await conConexion((db) => cerrarIntento(db, "hito", i.hitoId, i.hash, i.usuarioId));
    }
  }
  for (const i of await conConexion((db) => intentosPendientes(db, c.id))) {
    const est = await estadoTransaccion(i.hash);
    if (est === "exitosa") await registrarEnRed(c, i, 1);
    else if (est === "fallida" || (est === "no_encontrada" && i.vencido)) {
      await conConexion((db) => cerrarIntento(db, "campana", c.id, i.hash, i.usuarioId));
    }
  }
}

/** ¿Queda algo enviado sin confirmar? */
export async function hayPendientes(c: CampanaTraslado): Promise<boolean> {
  return conConexion(async (db) => (await intentosLiberacion(db, c.id)).length + (await intentosPendientes(db, c.id)).length > 0);
}
