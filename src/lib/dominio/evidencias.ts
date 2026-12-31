import { createHash, randomUUID } from "node:crypto";
import type { Ejecutor } from "./campanas";

/** Error de regla de negocio (mensaje apto para el usuario). */
export class ErrorDominio extends Error {}

export const MAX_BYTES = 5 * 1024 * 1024;
export const MAX_PENDIENTES = 50;
export const ESTADOS_CAMPANA_EVIDENCIA = ["aprobada", "publicada", "en_ejecucion"];

export type TipoArchivo = { mime: string; ext: string };

/** Detecta el tipo real por los bytes iniciales (no confía en el nombre ni en el Content-Type). */
export function detectarTipo(b: Uint8Array): TipoArchivo | null {
  const eq = (o: number, s: number[]) => s.every((v, i) => b[o + i] === v);
  if (eq(0, [0xff, 0xd8, 0xff])) return { mime: "image/jpeg", ext: "jpg" };
  if (eq(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { mime: "image/png", ext: "png" };
  if (eq(0, [0x52, 0x49, 0x46, 0x46]) && eq(8, [0x57, 0x45, 0x42, 0x50])) return { mime: "image/webp", ext: "webp" };
  if (eq(0, [0x25, 0x50, 0x44, 0x46, 0x2d])) return { mime: "application/pdf", ext: "pdf" };
  return null;
}

/** Valida tamaño y tipo; devuelve el tipo detectado y el SHA-256 (hex) de los bytes. */
export function validarArchivo(b: Uint8Array): TipoArchivo & { sha256: string } {
  if (b.length === 0) throw new ErrorDominio("El archivo está vacío.");
  if (b.length > MAX_BYTES) throw new ErrorDominio("El archivo supera el máximo de 5 MB.");
  const t = detectarTipo(b);
  if (!t) throw new ErrorDominio("Formato no permitido. Usa JPG, PNG, WebP o PDF.");
  return { ...t, sha256: createHash("sha256").update(b).digest("hex") };
}

export function nuevaClave(campanaId: string, hitoId: string, ext: string): string {
  return `evidencias/${campanaId}/${hitoId}/${randomUUID()}.${ext}`;
}

/**
 * Comprueba que el hito pertenece a una campaña del usuario (grupo) y admite evidencia.
 * Se llama antes de subir el archivo al bucket.
 */
export async function verificarHitoSubible(db: Ejecutor, hitoId: string, usuarioId: string): Promise<{ campanaId: string }> {
  const r = (await db.query(
    `SELECT h.estado AS hito_estado, c.id AS campana_id, c.estado AS campana_estado
       FROM hito h JOIN campana c ON c.id = h.campana_id JOIN grupo g ON g.id = c.grupo_id
      WHERE h.id = $1 AND g.usuario_id = $2`, [hitoId, usuarioId],
  )).rows[0];
  if (!r) throw new ErrorDominio("Hito no encontrado.");
  if (!ESTADOS_CAMPANA_EVIDENCIA.includes(r.campana_estado)) throw new ErrorDominio("La campaña aún no admite evidencias.");
  if (!["pendiente", "evidencia_enviada"].includes(r.hito_estado)) throw new ErrorDominio("Este hito ya fue aprobado; no admite más evidencia.");
  const n = (await db.query("SELECT count(*)::int AS n FROM evidencia WHERE hito_id = $1 AND estado = 'enviada'", [hitoId])).rows[0].n;
  if (n >= MAX_PENDIENTES) throw new ErrorDominio(`Este hito ya tiene ${MAX_PENDIENTES} archivos en revisión. Espera a que la fundación los revise.`);
  return { campanaId: r.campana_id };
}

async function conTx<T>(db: Ejecutor, fn: () => Promise<T>): Promise<T> {
  await db.query("BEGIN");
  try {
    const r = await fn();
    await db.query("COMMIT");
    return r;
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  }
}

export type NuevaEvidencia = {
  hitoId: string;
  usuarioId: string;
  archivoKey: string;
  sha256: string;
  descripcion: string;
  cumplePrivacidad: boolean;
};

/** Registra la evidencia y deja el hito en evidencia_enviada. */
export async function registrarEvidencia(db: Ejecutor, i: NuevaEvidencia): Promise<string> {
  if (!i.cumplePrivacidad) throw new ErrorDominio("Debes confirmar que la evidencia cumple la política de privacidad.");
  const desc = i.descripcion.trim();
  if (!desc) throw new ErrorDominio("La descripción es obligatoria.");
  if (desc.length > 2000) throw new ErrorDominio("La descripción es demasiado larga.");
  return conTx(db, async () => {
    await db.query("SELECT id FROM hito WHERE id = $1 FOR UPDATE", [i.hitoId]);
    // Frena una cancelación simultánea (mismo orden de bloqueo que la liberación: hito y luego campaña).
    await db.query("SELECT c.id FROM campana c JOIN hito h ON h.campana_id = c.id WHERE h.id = $1 FOR SHARE OF c", [i.hitoId]);
    await verificarHitoSubible(db, i.hitoId, i.usuarioId);
    const ev = (await db.query(
      `INSERT INTO evidencia (hito_id, archivo_key, sha256, descripcion, cumple_privacidad)
       VALUES ($1,$2,$3,$4,true) RETURNING id`, [i.hitoId, i.archivoKey, i.sha256, desc],
    )).rows[0];
    await db.query("UPDATE hito SET estado = 'evidencia_enviada' WHERE id = $1", [i.hitoId]);
    return ev.id as string;
  });
}

/** Gancho tras aprobar: la liberación requiere firmas en la wallet de RS (ver liberacion.ts y LiberarHito); aquí no hay nada que hacer en el servidor. */
export async function alAprobarHito(hitoId: string): Promise<void> {
  void hitoId; // El hito queda 'aprobado'; RS lo libera desde /rs/evidencias (componente LiberarHito).
}

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_VISTAS = 500;
const RECARGA = "La lista de evidencias cambió. Recarga la página y revísala de nuevo.";

/** Valida (entrada no confiable) los ids de los archivos que RS vio. */
function idsVistos(v: unknown): string[] {
  const ids = Array.isArray(v) && v.length <= MAX_VISTAS ? v.map((x) => (typeof x === "string" ? x.toLowerCase() : "")) : [];
  if (!ids.length || !ids.every((x) => RE_UUID.test(x)) || new Set(ids).size !== ids.length) throw new ErrorDominio(RECARGA);
  return ids;
}

/**
 * RS aprueba o rechaza la evidencia pendiente de un hito. Rechazar exige comentario.
 * `vistas` son los ids mostrados a RS: si no coinciden con los pendientes, no cambia nada.
 */
export async function revisarHito(
  db: Ejecutor, hitoId: string, decision: "aprobar" | "rechazar", revisorId: string, vistas: unknown, comentario?: string,
): Promise<void> {
  const motivo = comentario?.trim() ?? "";
  if (decision === "rechazar" && !motivo) throw new ErrorDominio("El motivo del rechazo es obligatorio.");
  const ids = idsVistos(vistas);
  await conTx(db, async () => {
    const h = (await db.query("SELECT estado FROM hito WHERE id = $1 FOR UPDATE", [hitoId])).rows[0];
    if (!h) throw new ErrorDominio("Hito no encontrado.");
    const c = (await db.query("SELECT c.estado FROM campana c JOIN hito h ON h.campana_id = c.id WHERE h.id = $1 FOR SHARE OF c", [hitoId])).rows[0];
    if (c?.estado === "cancelada") throw new ErrorDominio("La campaña está cancelada; ya no se revisan evidencias.");
    if (h.estado !== "evidencia_enviada") throw new ErrorDominio("El hito no tiene evidencia pendiente de revisión.");
    const pendientes = (await db.query("SELECT id FROM evidencia WHERE hito_id=$1 AND estado='enviada'", [hitoId])).rows;
    if (pendientes.length !== ids.length || !pendientes.every((e) => ids.includes(e.id))) throw new ErrorDominio(RECARGA);
    if (decision === "aprobar") {
      await db.query("UPDATE evidencia SET estado='aprobada', revisor_id=$2 WHERE hito_id=$1 AND estado='enviada' AND id = ANY($3::uuid[])", [hitoId, revisorId, ids]);
      await db.query("UPDATE hito SET estado='aprobado', aprobado_por=$2 WHERE id=$1", [hitoId, revisorId]);
      await db.query("INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id) VALUES ($1, 'evidencia:aprobada', 'hito', $2)", [revisorId, hitoId]);
    } else {
      await db.query("UPDATE evidencia SET estado='rechazada', motivo_rechazo=$3, revisor_id=$2 WHERE hito_id=$1 AND estado='enviada' AND id = ANY($4::uuid[])", [hitoId, revisorId, motivo, ids]);
      await db.query("UPDATE hito SET estado='pendiente' WHERE id=$1", [hitoId]);
      await db.query("INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id) VALUES ($1, 'evidencia:rechazada', 'hito', $2)", [revisorId, hitoId]);
    }
  });
  if (decision === "aprobar") await alAprobarHito(hitoId);
}
