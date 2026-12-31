// Imágenes de campañas y del perfil del grupo (issue #73). Se guardan reducidas en PostgreSQL.
import { createHash } from "node:crypto";
import type { Consulta } from "./aportes";
import type { Estado } from "./campanas";

/** Error de regla de negocio (mensaje apto para el usuario). */
export class ErrorDominio extends Error {}

/** Tipo real por los bytes iniciales (no confía en el nombre ni en el Content-Type). */
function detectarTipo(b: Uint8Array): { mime: string } | null {
  const eq = (o: number, s: number[]) => s.every((v, i) => b[o + i] === v);
  if (eq(0, [0xff, 0xd8, 0xff])) return { mime: "image/jpeg" };
  if (eq(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { mime: "image/png" };
  if (eq(0, [0x52, 0x49, 0x46, 0x46]) && eq(8, [0x57, 0x45, 0x42, 0x50])) return { mime: "image/webp" };
  return null;
}

export const MAX_IMAGEN = 1.5 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const esUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

export type ImagenValida = { mime: string; sha256: string; bytes: number };

/** Solo JPG, PNG o WebP (por los bytes, no por el nombre) y hasta 1,5 MB. */
export function validarImagen(b: Uint8Array): ImagenValida {
  if (b.length === 0) throw new ErrorDominio("La imagen está vacía.");
  if (b.length > MAX_IMAGEN) throw new ErrorDominio("La imagen supera 1,5 MB.");
  const t = detectarTipo(b);
  if (!t) throw new ErrorDominio("Formato no permitido. Usa JPG, PNG o WebP.");
  return { mime: t.mime, sha256: createHash("sha256").update(b).digest("hex"), bytes: b.length };
}

async function insertar(db: Consulta, usuarioId: string, datos: Uint8Array, v: ImagenValida): Promise<string> {
  const r = await db.query(
    "INSERT INTO imagen (datos, mime, sha256, bytes, subida_por, consentimiento) VALUES ($1, $2, $3, $4, $5, true) RETURNING id",
    [Buffer.from(datos), v.mime, v.sha256, v.bytes, usuarioId],
  );
  return r.rows[0].id as string;
}

/** Foto del perfil del grupo. Reemplaza la anterior. */
export async function guardarFotoGrupo(db: Consulta, usuarioId: string, datos: Uint8Array, v: ImagenValida, consentimiento: boolean): Promise<string> {
  if (!consentimiento) throw new ErrorDominio("Confirma que tienes autorización para publicar la imagen.");
  const g = (await db.query("SELECT foto_id FROM grupo WHERE usuario_id = $1", [usuarioId])).rows[0];
  if (!g) throw new ErrorDominio("No encontramos tu organización.");
  const id = await insertar(db, usuarioId, datos, v);
  await db.query("UPDATE grupo SET foto_id = $1 WHERE usuario_id = $2", [id, usuarioId]);
  if (g.foto_id) await db.query("DELETE FROM imagen WHERE id = $1", [g.foto_id]);
  return id;
}

// Debe coincidir con ESTADOS_EDITABLES de ./campanas (sin import en ejecución para poder probar con node).
const ESTADOS_PORTADA_EDITABLE: Estado[] = ["borrador", "subida", "rechazada"];

/** Portada de una campaña propia. Reemplaza la anterior. Solo en estados editables, como el texto. */
export async function guardarPortada(db: Consulta, usuarioId: string, campanaId: string, datos: Uint8Array, v: ImagenValida, consentimiento: boolean): Promise<string> {
  if (!consentimiento) throw new ErrorDominio("Confirma que tienes autorización para publicar la imagen.");
  const c = (await db.query(
    "SELECT c.id FROM campana c JOIN grupo g ON g.id = c.grupo_id WHERE c.id = $1 AND g.usuario_id = $2", [campanaId, usuarioId],
  )).rows[0];
  if (!c) throw new ErrorDominio("Campaña no encontrada.");
  const id = await insertar(db, usuarioId, datos, v);
  // Estado y portada anterior se resuelven en una sola sentencia con la fila bloqueada: sin carrera con el envío
  // a revisión ni con otra subida simultánea (que dejaría una imagen huérfana).
  const r = await db.query(
    `UPDATE campana SET portada_id = $1
       FROM (SELECT id AS campana_id, portada_id AS previa FROM campana WHERE id = $2 FOR UPDATE) anterior
      WHERE id = anterior.campana_id AND estado = ANY($3::text[]) RETURNING anterior.previa`,
    [id, campanaId, ESTADOS_PORTADA_EDITABLE],
  );
  if (r.rows.length === 0) {
    await db.query("DELETE FROM imagen WHERE id = $1", [id]);
    throw new ErrorDominio("La portada no se puede cambiar después de enviar la campaña a revisión.");
  }
  const previa = r.rows[0].previa;
  if (previa) await db.query("DELETE FROM imagen WHERE id = $1", [previa]);
  return id;
}

const limpiar = (v: unknown, max: number): string | null => {
  if (v == null) return null;
  if (typeof v !== "string") throw new ErrorDominio("Texto inválido.");
  const t = v.trim();
  if (t.length > max) throw new ErrorDominio(`El texto supera ${max} caracteres.`);
  return t === "" ? null : t;
};

/** Texto del perfil público del grupo (motivo y actividades). */
export async function guardarTextosPerfil(db: Consulta, usuarioId: string, motivo: unknown, actividades: unknown): Promise<void> {
  const m = limpiar(motivo, 600);
  const a = limpiar(actividades, 800);
  const r = await db.query("UPDATE grupo SET motivo = $1, actividades = $2 WHERE usuario_id = $3 RETURNING id", [m, a, usuarioId]);
  if (r.rows.length === 0) throw new ErrorDominio("No encontramos tu organización.");
}

/** Imagen incrustada (data URL), sin filtro de visibilidad: quien llama debe haber autorizado antes el acceso. */
export async function imagenIncrustada(db: Consulta, id: string | null): Promise<string | null> {
  if (!esUuid(id)) return null;
  const row = (await db.query("SELECT datos, mime FROM imagen WHERE id = $1", [id])).rows[0];
  return row ? `data:${row.mime};base64,${Buffer.from(row.datos as Uint8Array).toString("base64")}` : null;
}

/** Imagen pública solo si es la foto de un grupo activo o la portada de una campaña visible. */
export async function imagenPublica(db: Consulta, id: string): Promise<{ datos: Buffer; mime: string } | null> {
  if (!esUuid(id)) return null;
  const r = await db.query(
    `SELECT i.datos, i.mime FROM imagen i
      WHERE i.id = $1 AND (
        EXISTS (SELECT 1 FROM grupo g JOIN usuario u ON u.id = g.usuario_id WHERE g.foto_id = i.id AND u.activo = true)
        OR EXISTS (SELECT 1 FROM campana c WHERE c.portada_id = i.id AND (c.estado IN ('publicada','en_ejecucion','completada')
          OR (c.estado = 'cancelada' AND EXISTS (SELECT 1 FROM cancelacion x WHERE x.campana_id = c.id)))))`,
    [id],
  );
  const row = r.rows[0];
  return row ? { datos: row.datos as Buffer, mime: row.mime as string } : null;
}
