// Lógica de dominio de campañas (RF-17..RF-26). Funciones puras que reciben un ejecutor
// {query(sql, params)} sobre UNA sola conexión (cliente de pg o PGlite).
import type { NecesidadInput } from "./necesidades";
export type Ejecutor = { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> }; // eslint-disable-line @typescript-eslint/no-explicit-any

export type Estado =
  | "borrador" | "subida" | "en_revision" | "corregida" | "aprobada"
  | "publicada" | "en_ejecucion" | "completada" | "rechazada" | "descartada" | "cancelada";
export type Actor = "grupo" | "rs";

export class ErrorDominio extends Error {}

/** RF-45: líneas temáticas y ODS de la fundación (opcionales en cada campaña). */
export const LINEAS_TEMATICAS = ["Conservación", "Economía circular", "Turismo sostenible", "Desarrollo territorial"] as const;
export const ODS_FUNDACION: { numero: string; nombre: string }[] = [
  { numero: "4", nombre: "Educación de calidad" },
  { numero: "11", nombre: "Ciudades y comunidades sostenibles" },
  { numero: "12", nombre: "Producción y consumo responsables" },
  { numero: "13", nombre: "Acción por el clima" },
  { numero: "17", nombre: "Alianzas para lograr los objetivos" },
];

export type CampanaInput = {
  titulo: string;
  descripcion: string;
  meta: number;
  presupuesto: number;
  entregables: string[];
  hitos: { descripcion: string; monto: number }[];
  lineaTematica?: string | null;
  ods?: string[];
  /** Necesidades en especie (issue #98): lo que se espera recibir como donación en especie. Opcional. */
  necesidades?: NecesidadInput[];
};

// SRS v0.3: "rechazada" es devolución con observaciones y el grupo puede editar y reenviar.
export const ESTADOS_EDITABLES: Estado[] = ["borrador", "subida", "rechazada"];

export const PLAZO_MAX_DIAS = 180;

// Tabla de transiciones (SRS 6.2): [desde][hacia] = actor permitido.
// aprobada→publicada (RS) se hace con publicarCampana (necesita plazo y tasa), no con cambiarEstado.
export const TRANSICIONES: Partial<Record<Estado, Partial<Record<Estado, Actor>>>> = {
  borrador: { subida: "grupo" },
  subida: { en_revision: "grupo" },
  en_revision: { aprobada: "rs", rechazada: "rs", descartada: "rs" },
  rechazada: { corregida: "grupo" },
  corregida: { aprobada: "rs", rechazada: "rs", descartada: "rs" },
};

const cop = (n: number) => `${Math.round(n).toLocaleString("es-CO")} COP`;

/** RF-17: solo grupos habilitados crean campañas. Punto único para relajarlo en la demo. */
export function grupoPuedeCrearCampanas(estadoHabilitacion: string): boolean {
  return estadoHabilitacion === "habilitado";
}

export const MAX_NECESIDADES = 30;

export function validarNecesidades(n: NecesidadInput[]): string[] {
  const e: string[] = [];
  if (n.length > MAX_NECESIDADES) e.push(`Demasiadas necesidades en especie (máximo ${MAX_NECESIDADES}).`);
  n.forEach((x, k) => {
    const p = `La necesidad en especie ${k + 1}`;
    if (!x.descripcion) e.push(`${p} necesita descripción.`);
    else if (x.descripcion.length > 200) e.push(`${p} admite hasta 200 caracteres.`);
    if (!Number.isFinite(x.cantidad) || x.cantidad <= 0) e.push(`${p} necesita una cantidad mayor que cero.`);
    if (!Number.isFinite(x.valorUnitario) || x.valorUnitario <= 0) e.push(`${p} necesita un valor unitario mayor que cero.`);
  });
  return e;
}

export function normalizar(i: CampanaInput): CampanaInput {
  return {
    titulo: String(i.titulo ?? "").trim(),
    descripcion: String(i.descripcion ?? "").trim(),
    meta: Number(i.meta),
    presupuesto: Number(i.presupuesto),
    entregables: (i.entregables ?? []).map((e) => String(e).trim()).filter(Boolean),
    hitos: (i.hitos ?? []).map((h) => ({ descripcion: String(h.descripcion ?? "").trim(), monto: Number(h.monto) })).filter((h) => h.descripcion || h.monto),
    lineaTematica: String(i.lineaTematica ?? "").trim() || null,
    ods: [...new Set((Array.isArray(i.ods) ? i.ods : []).map((o) => String(o).trim()).filter(Boolean))].sort((a, b) => Number(a) - Number(b)),
    necesidades: (Array.isArray(i.necesidades) ? i.necesidades : [])
      .map((n) => ({ descripcion: String(n?.descripcion ?? "").replace(/\s+/g, " ").trim(), cantidad: Number(n?.cantidad), valorUnitario: Number(n?.valorUnitario) }))
      .filter((n) => n.descripcion || n.cantidad || n.valorUnitario),
  };
}

/** Validación mínima para guardar un borrador (restricciones de la BD y longitudes). */
export function validarBasico(i: CampanaInput): string[] {
  const e: string[] = [];
  if (!i.titulo) e.push("El título es obligatorio.");
  if (i.titulo.length > 200) e.push("El título no puede superar 200 caracteres.");
  if (i.descripcion.length > 5000) e.push("La descripción no puede superar 5000 caracteres.");
  if (i.lineaTematica && !(LINEAS_TEMATICAS as readonly string[]).includes(i.lineaTematica)) e.push("La línea temática no es válida.");
  if ((i.ods ?? []).some((o) => !ODS_FUNDACION.some((d) => d.numero === o))) e.push("Algún ODS no es válido.");
  if (!Number.isFinite(i.meta) || i.meta <= 0) e.push("La meta debe ser un número mayor que cero.");
  if (!Number.isFinite(i.presupuesto) || i.presupuesto <= 0) e.push("El presupuesto debe ser un número mayor que cero.");
  if (i.entregables.length > 50 || i.hitos.length > 50) e.push("Demasiados entregables o hitos (máximo 50).");
  if (i.entregables.some((x) => x.length > 500) || i.hitos.some((h) => h.descripcion.length > 500)) e.push("Cada entregable o hito admite hasta 500 caracteres.");
  e.push(...validarNecesidades(i.necesidades ?? []));
  i.hitos.forEach((h, k) => {
    if (!h.descripcion) e.push(`El hito ${k + 1} necesita descripción.`);
    if (!Number.isFinite(h.monto) || h.monto <= 0) e.push(`El monto del hito ${k + 1} debe ser mayor que cero.`);
  });
  return e;
}

export async function presupuestoMinimo(db: Ejecutor): Promise<number> {
  const r = await db.query("SELECT valor FROM parametro WHERE clave = 'presupuesto_minimo'");
  const v = Number(r.rows[0]?.valor);
  return Number.isFinite(v) ? v : 0;
}

/** Validaciones para subir (RF-19, RF-20 y completitud). Devuelve lista de errores. */
export function validarParaSubir(i: CampanaInput, minimo: number): string[] {
  const e = validarBasico(i);
  if (!i.descripcion) e.push("La descripción es obligatoria.");
  if (i.entregables.length < 1) e.push("Agrega al menos un entregable.");
  if (i.hitos.length < 1) e.push("Agrega al menos un hito.");
  if (Number.isFinite(i.presupuesto) && i.presupuesto < minimo)
    e.push(`El presupuesto debe ser al menos ${cop(minimo)} (mínimo vigente).`);
  if (i.hitos.length && i.hitos.every((h) => Number.isFinite(h.monto))) {
    const suma = i.hitos.reduce((a, h) => a + h.monto, 0);
    const dif = i.presupuesto - suma;
    if (Math.abs(dif) > 0.005)
      e.push(dif > 0
        ? `La suma de los hitos (${cop(suma)}) no coincide con el presupuesto (${cop(i.presupuesto)}): faltan ${cop(dif)}.`
        : `La suma de los hitos (${cop(suma)}) no coincide con el presupuesto (${cop(i.presupuesto)}): sobran ${cop(-dif)}.`);
  }
  return e;
}

async function conTx<T>(db: Ejecutor, fn: () => Promise<T>): Promise<T> {
  await db.query("BEGIN");
  try {
    const r = await fn();
    await db.query("COMMIT");
    return r;
  } catch (err) {
    try { await db.query("ROLLBACK"); } catch { /* conservar error original */ }
    throw err;
  }
}

async function reemplazarHijos(db: Ejecutor, campanaId: string, i: CampanaInput) {
  await db.query("DELETE FROM entregable WHERE campana_id = $1", [campanaId]);
  await db.query("DELETE FROM hito WHERE campana_id = $1", [campanaId]);
  await db.query("DELETE FROM necesidad_especie WHERE campana_id = $1", [campanaId]);
  for (const d of i.entregables) await db.query("INSERT INTO entregable (campana_id, descripcion) VALUES ($1,$2)", [campanaId, d]);
  let ordenN = 1;
  for (const n of i.necesidades ?? []) await db.query("INSERT INTO necesidad_especie (campana_id, orden, descripcion, cantidad, valor_unitario) VALUES ($1,$2,$3,$4,$5)", [campanaId, ordenN++, n.descripcion, n.cantidad, n.valorUnitario]);
  let orden = 1;
  for (const h of i.hitos) await db.query("INSERT INTO hito (campana_id, orden, descripcion, monto) VALUES ($1,$2,$3,$4)", [campanaId, orden++, h.descripcion, h.monto]);
}

export async function crearBorrador(db: Ejecutor, grupoId: string, input: CampanaInput, usuarioId: string): Promise<string> {
  const g = await db.query("SELECT estado_habilitacion FROM grupo WHERE id = $1", [grupoId]);
  if (!g.rows[0]) throw new ErrorDominio("Grupo no encontrado.");
  if (g.rows[0].estado_habilitacion === "revocado")
    throw new ErrorDominio("El Sello Renova de tu organización fue revocado; no está habilitada para crear campañas nuevas.");
  if (!grupoPuedeCrearCampanas(g.rows[0].estado_habilitacion))
    throw new ErrorDominio("Tu organización aún no está habilitada. Completa los cursos y espera la aprobación de Renova para crear campañas.");
  const i = normalizar(input);
  const errs = validarBasico(i);
  if (errs.length) throw new ErrorDominio(errs.join(" "));
  return conTx(db, async () => {
    const r = await db.query(
      "INSERT INTO campana (grupo_id, titulo, descripcion, meta, presupuesto, linea_tematica, ods) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id",
      [grupoId, i.titulo, i.descripcion, i.meta, i.presupuesto, i.lineaTematica, i.ods && i.ods.length ? i.ods : null],
    );
    const id = r.rows[0].id as string;
    await reemplazarHijos(db, id, i);
    await db.query("INSERT INTO historial_estado (campana_id, estado_anterior, estado_nuevo, comentario, usuario_id) VALUES ($1,NULL,'borrador',NULL,$2)", [id, usuarioId]);
    return id;
  });
}

export async function actualizarCampana(db: Ejecutor, campanaId: string, input: CampanaInput): Promise<void> {
  const c = await db.query("SELECT estado FROM campana WHERE id = $1", [campanaId]);
  if (!c.rows[0]) throw new ErrorDominio("Campaña no encontrada.");
  if (!ESTADOS_EDITABLES.includes(c.rows[0].estado))
    throw new ErrorDominio(`La campaña no se puede editar en estado "${c.rows[0].estado}".`);
  const i = normalizar(input);
  const errs = validarBasico(i);
  if (errs.length) throw new ErrorDominio(errs.join(" "));
  await conTx(db, async () => {
    // El estado se vuelve a exigir aquí: la campaña pudo enviarse después de la consulta anterior.
    const u = await db.query("UPDATE campana SET titulo=$2, descripcion=$3, meta=$4, presupuesto=$5, linea_tematica=$6, ods=$7 WHERE id=$1 AND estado = ANY($8::text[]) RETURNING id",
      [campanaId, i.titulo, i.descripcion, i.meta, i.presupuesto, i.lineaTematica, i.ods && i.ods.length ? i.ods : null, ESTADOS_EDITABLES]);
    if (!u.rows[0]) throw new ErrorDominio("La campaña cambió de estado; recarga e intenta de nuevo.");
    await reemplazarHijos(db, campanaId, i);
  });
}

export async function cargarEntrada(db: Ejecutor, campanaId: string): Promise<CampanaInput> {
  const c = await db.query("SELECT titulo, descripcion, meta, presupuesto, linea_tematica, ods FROM campana WHERE id=$1", [campanaId]);
  const e = await db.query("SELECT descripcion FROM entregable WHERE campana_id=$1 ORDER BY id", [campanaId]);
  const h = await db.query("SELECT descripcion, monto FROM hito WHERE campana_id=$1 ORDER BY orden", [campanaId]);
  const n = await db.query("SELECT descripcion, cantidad, valor_unitario FROM necesidad_especie WHERE campana_id=$1 ORDER BY orden", [campanaId]);
  const r = c.rows[0];
  return {
    necesidades: n.rows.map((x) => ({ descripcion: x.descripcion, cantidad: Number(x.cantidad), valorUnitario: Number(x.valor_unitario) })),
    titulo: r.titulo, descripcion: r.descripcion ?? "", meta: Number(r.meta), presupuesto: Number(r.presupuesto),
    lineaTematica: r.linea_tematica ?? null, ods: r.ods ?? [],
    entregables: e.rows.map((x) => x.descripcion),
    hitos: h.rows.map((x) => ({ descripcion: x.descripcion, monto: Number(x.monto) })),
  };
}

/** Cambia el estado aplicando la tabla de transiciones. Escribe historial_estado. */
export async function cambiarEstado(
  db: Ejecutor, campanaId: string, nuevo: Estado, actor: Actor, usuarioId: string, comentario?: string,
): Promise<void> {
  const c = await db.query("SELECT estado FROM campana WHERE id = $1", [campanaId]);
  if (!c.rows[0]) throw new ErrorDominio("Campaña no encontrada.");
  const actual = c.rows[0].estado as Estado;
  const permitido = TRANSICIONES[actual]?.[nuevo];
  if (!permitido) throw new ErrorDominio(`Transición no permitida: ${actual} → ${nuevo}.`);
  if (permitido !== actor) throw new ErrorDominio(`Solo ${permitido === "rs" ? "Renova (revisión)" : "el grupo"} puede pasar de ${actual} a ${nuevo}.`);
  const com = (comentario ?? "").trim();
  if ((nuevo === "rechazada" || nuevo === "descartada") && !com)
    throw new ErrorDominio(nuevo === "rechazada" ? "Las observaciones son obligatorias al devolver la campaña." : "El motivo es obligatorio al descartar la campaña.");
  if (com.length > 2000) throw new ErrorDominio("El comentario no puede superar 2000 caracteres.");
  await conTx(db, async () => {
    const u = await db.query("UPDATE campana SET estado=$2 WHERE id=$1 AND estado=$3 RETURNING id", [campanaId, nuevo, actual]);
    if (!u.rows[0]) throw new ErrorDominio("La campaña cambió de estado; recarga e intenta de nuevo.");
    // Se valida con la fila ya bloqueada; un error revierte el cambio de estado.
    if ((actual === "borrador" && nuevo === "subida") || (actual === "subida" && nuevo === "en_revision") || (actual === "rechazada" && nuevo === "corregida")) {
      const errs = validarParaSubir(await cargarEntrada(db, campanaId), await presupuestoMinimo(db));
      if (errs.length) throw new ErrorDominio(errs.join(" "));
    }
    await db.query("INSERT INTO historial_estado (campana_id, estado_anterior, estado_nuevo, comentario, usuario_id) VALUES ($1,$2,$3,$4,$5)", [campanaId, actual, nuevo, com || null, usuarioId]);
    await db.query("INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id) VALUES ($1, $2, 'campana', $3)", [usuarioId, `campana:${nuevo}`, campanaId]);
  });
}

/** Atajo del grupo: valida y envía (borrador→subida→en_revision, o rechazada→corregida). */
export async function enviarARevision(db: Ejecutor, campanaId: string, usuarioId: string): Promise<void> {
  const c = await db.query("SELECT estado FROM campana WHERE id = $1", [campanaId]);
  const estado = c.rows[0]?.estado as Estado | undefined;
  if (!estado) throw new ErrorDominio("Campaña no encontrada.");
  if (estado === "rechazada") {
    await cambiarEstado(db, campanaId, "corregida", "grupo", usuarioId);
    return;
  }
  if (estado === "borrador") await cambiarEstado(db, campanaId, "subida", "grupo", usuarioId);
  if (estado === "borrador" || estado === "subida") {
    await cambiarEstado(db, campanaId, "en_revision", "grupo", usuarioId);
    return;
  }
  throw new ErrorDominio(`No se puede enviar a revisión desde el estado "${estado}".`);
}

/** RF-26: RS publica una campaña aprobada, fija el plazo de financiación y congela la tasa COP/USDC. */
export async function publicarCampana(db: Ejecutor, campanaId: string, rsUsuarioId: string, plazoFinanciacion: Date): Promise<void> {
  if (!(plazoFinanciacion instanceof Date) || Number.isNaN(plazoFinanciacion.getTime()))
    throw new ErrorDominio("El plazo de financiación no es una fecha válida.");
  const ahora = Date.now();
  if (plazoFinanciacion.getTime() <= ahora) throw new ErrorDominio("El plazo de financiación debe ser una fecha futura.");
  if (plazoFinanciacion.getTime() > ahora + PLAZO_MAX_DIAS * 86400000)
    throw new ErrorDominio(`El plazo de financiación no puede superar ${PLAZO_MAX_DIAS} días.`);
  const c = await db.query("SELECT estado, tasa_cop_usdc FROM campana WHERE id = $1", [campanaId]);
  if (!c.rows[0]) throw new ErrorDominio("Campaña no encontrada.");
  if (c.rows[0].estado !== "aprobada") throw new ErrorDominio(`Solo se puede publicar una campaña aprobada (estado actual: "${c.rows[0].estado}").`);
  // La tasa fijada al crear el escrow se conserva; si no hay, se usa la vigente.
  let tasa = Number(c.rows[0].tasa_cop_usdc);
  if (!Number.isFinite(tasa) || tasa <= 0) {
    const t = await db.query("SELECT valor FROM parametro WHERE clave = 'tasa_cop_usdc'");
    tasa = Number(t.rows[0]?.valor);
  }
  if (!Number.isFinite(tasa) || tasa <= 0) throw new ErrorDominio("No hay una tasa COP/USD vigente configurada.");
  await conTx(db, async () => {
    const u = await db.query(
      "UPDATE campana SET estado='publicada', publicada_en=now(), plazo_financiacion=$2, tasa_cop_usdc=$3 WHERE id=$1 AND estado='aprobada' RETURNING id",
      [campanaId, plazoFinanciacion.toISOString(), tasa],
    );
    if (!u.rows[0]) throw new ErrorDominio("La campaña cambió de estado; recarga e intenta de nuevo.");
    await db.query("INSERT INTO historial_estado (campana_id, estado_anterior, estado_nuevo, comentario, usuario_id) VALUES ($1,'aprobada','publicada',NULL,$2)", [campanaId, rsUsuarioId]);
    await db.query("INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id) VALUES ($1, 'campana:publicada', 'campana', $2)", [rsUsuarioId, campanaId]);
  });
}

/** Aportes confirmados en COP equivalentes (USDC confirmado x tasa congelada de la campaña). */
export async function montoFondeado(db: Ejecutor, campanaId: string): Promise<number> {
  const r = await db.query(
    `SELECT COALESCE(SUM(a.monto_usdc), 0) * COALESCE(MAX(c.tasa_cop_usdc), 0) AS cop
       FROM campana c LEFT JOIN aporte a ON a.campana_id = c.id AND a.estado = 'confirmado'
      WHERE c.id = $1`,
    [campanaId],
  );
  return Number(r.rows[0]?.cop ?? 0);
}

/** Listado público: solo publicada y en_ejecucion; nunca datos de contacto. */
export async function listarCampanasPublicas(db: Ejecutor) {
  const r = await db.query(
    `SELECT c.id, c.titulo, c.estado, c.meta, c.presupuesto, c.plazo_financiacion, c.tasa_cop_usdc, c.portada_id, c.linea_tematica, c.ods, g.nombre_organizacion
     FROM campana c JOIN grupo g ON g.id = c.grupo_id
     WHERE c.estado IN ('publicada','en_ejecucion') ORDER BY c.publicada_en DESC NULLS LAST`,
  );
  return r.rows;
}
