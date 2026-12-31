// Donaciones en especie con custodia (issue #45; SRS v0.5 sección 3.10, propuesto).
// Funciones sobre un ejecutor {query}. El valor en especie es informativo: nunca se suma a los USDC ni libera fondos.
// Sin imports en runtime de otros módulos de dominio (los scripts de prueba corren con Node).
import { createHash } from "node:crypto";
type Consulta = { query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> };
export type Ejecutor = Consulta & {
  connect?: () => Promise<Consulta & { release: () => void }>;
  release?: () => void;
};

export class ErrorEspecie extends Error {}

export type EstadoEspecie = "registrada" | "rechazada" | "validada" | "en_transito" | "entregada" | "en_uso" | "cancelada";
export type RolActor = "donador" | "grupo" | "rs" | "admin";
export type Actor = { usuarioId: string; rol: RolActor };

export const ETIQUETA_ESPECIE: Record<EstadoEspecie, string> = {
  registrada: "Registrada",
  rechazada: "Rechazada",
  validada: "Validada (con el donador)",
  en_transito: "En tránsito",
  entregada: "Entregada (en poder del grupo)",
  en_uso: "En uso",
  cancelada: "Cancelada",
};

/** Transiciones permitidas, solo en este orden (RF-53). */
export const TRANSICIONES: Record<EstadoEspecie, EstadoEspecie[]> = {
  registrada: ["validada", "rechazada", "cancelada"],
  validada: ["en_transito", "cancelada"],
  en_transito: ["entregada", "cancelada"],
  entregada: ["en_uso"],
  en_uso: [],
  rechazada: [],
  cancelada: [],
};

export const ESTADOS_CAMPANA_ESPECIE = ["publicada", "en_ejecucion"];
const esRS = (rol: RolActor) => rol === "rs" || rol === "admin";

export type RegistroEspecie = {
  campanaId: string;
  descripcion: string;
  categoria?: string;
  cantidad?: number;
  valorEstimado: number;
  municipio: string;
  municipioCodigo?: string;
  fechaPrevista?: string; // AAAA-MM-DD
  entregableId?: string;
  /** Necesidad en especie de la campaña a la que responde (issue #98). Si se indica, el valor sale de su valor unitario. */
  necesidadId?: string;
};

export type DonacionEspecie = {
  id: string;
  campanaId: string;
  donadorId: string | null;
  descripcion: string;
  categoria: string | null;
  cantidad: number;
  valorEstimado: number | null;
  valorValidado: number | null;
  municipio: string | null;
  estado: EstadoEspecie;
  motivo: string | null;
  recepcionConfirmada: boolean;
  creadaEn: Date;
};

export type MovimientoCustodia = {
  estado: EstadoEspecie;
  zona: string | null;
  nota: string | null;
  evidenciaSha256: string | null;
  usuarioId: string | null;
  fecha: Date;
};

async function enTransaccion<T>(ex: Ejecutor, fn: (c: Consulta) => Promise<T>): Promise<T> {
  // Un Pool tiene connect(); un cliente ya conectado (conConexion) tiene además release() y no puede volver a conectarse.
  const cli = ex.connect && !ex.release ? await ex.connect() : null;
  const c: Consulta = cli ?? ex;
  try {
    await c.query("BEGIN");
    const r = await fn(c);
    await c.query("COMMIT");
    return r;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    cli?.release();
  }
}

const limpiar = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim();

function mapear(r: Record<string, unknown>): DonacionEspecie {
  return {
    id: String(r.id),
    campanaId: String(r.campana_id),
    donadorId: (r.donador_id as string | null) ?? null,
    descripcion: String(r.descripcion),
    categoria: (r.categoria as string | null) ?? null,
    cantidad: Number(r.cantidad),
    valorEstimado: r.valor_estimado == null ? null : Number(r.valor_estimado),
    valorValidado: r.valor_validado == null ? null : Number(r.valor_validado),
    municipio: (r.municipio as string | null) ?? null,
    estado: String(r.estado) as EstadoEspecie,
    motivo: (r.motivo as string | null) ?? null,
    recepcionConfirmada: r.recepcion_confirmada_en != null,
    creadaEn: r.creada_en as Date,
  };
}

async function auditar(c: Consulta, usuarioId: string, accion: string, donacionId: string) {
  await c.query(
    "INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id) VALUES ($1, $2, 'donacion_especie', $3)",
    [usuarioId, accion, donacionId],
  );
}

/** Registro por un donador verificado, en una campaña publicada o en ejecución (RF-51). Estado inicial: registrada. */
export async function registrarDonacionEspecie(ex: Ejecutor, usuarioId: string, r: RegistroEspecie): Promise<string> {
  const descripcionIn = limpiar(r.descripcion);
  if (descripcionIn.length > 500 || (!r.necesidadId && descripcionIn.length < 3)) throw new ErrorEspecie("La descripción debe tener entre 3 y 500 caracteres.");
  const valorIn = Number(r.valorEstimado);
  if (!r.necesidadId && (!Number.isFinite(valorIn) || valorIn <= 0)) throw new ErrorEspecie("El valor estimado debe ser mayor que cero.");
  const cantidad = r.cantidad == null ? 1 : Number(r.cantidad);
  if (!Number.isFinite(cantidad) || cantidad <= 0) throw new ErrorEspecie("La cantidad debe ser mayor que cero.");
  const municipio = limpiar(r.municipio);
  if (municipio.length < 2 || municipio.length > 80) throw new ErrorEspecie("Indica el municipio de entrega (zona general, sin dirección).");
  const codigo = r.municipioCodigo ? limpiar(r.municipioCodigo) : null;
  if (codigo && !/^[0-9]{5}$/.test(codigo)) throw new ErrorEspecie("El código de municipio debe tener 5 dígitos.");
  if (r.fechaPrevista && !/^\d{4}-\d{2}-\d{2}$/.test(r.fechaPrevista)) throw new ErrorEspecie("La fecha prevista debe tener el formato AAAA-MM-DD.");
  const categoria = r.categoria ? limpiar(r.categoria).slice(0, 60) : null;

  return enTransaccion(ex, async (c) => {
    const d = (await c.query("SELECT id, estado_verificacion FROM donador WHERE usuario_id = $1", [usuarioId])).rows[0];
    if (!d) throw new ErrorEspecie("Solo un donador puede registrar una donación en especie.");
    if (d.estado_verificacion !== "verificado") throw new ErrorEspecie("Tu verificación como donador debe estar aprobada por RS.");
    const camp = (await c.query("SELECT estado FROM campana WHERE id = $1 FOR SHARE", [r.campanaId])).rows[0];
    if (!camp) throw new ErrorEspecie("La campaña no existe.");
    if (!ESTADOS_CAMPANA_ESPECIE.includes(String(camp.estado))) throw new ErrorEspecie("La campaña no recibe donaciones en este momento.");
    if (r.entregableId) {
      const e = (await c.query("SELECT 1 FROM entregable WHERE id = $1 AND campana_id = $2", [r.entregableId, r.campanaId])).rows[0];
      if (!e) throw new ErrorEspecie("El entregable no pertenece a la campaña.");
    }
    let descripcion = descripcionIn;
    let valor = valorIn;
    if (r.necesidadId) {
      // La fila de la necesidad se bloquea para que dos donadores no cubran más de lo que falta.
      const n = (await c.query(
        "SELECT descripcion, cantidad, valor_unitario FROM necesidad_especie WHERE id = $1 AND campana_id = $2 FOR UPDATE", [r.necesidadId, r.campanaId],
      )).rows[0];
      if (!n) throw new ErrorEspecie("La necesidad no pertenece a la campaña.");
      const usada = Number((await c.query(
        "SELECT COALESCE(SUM(cantidad), 0) AS t FROM donacion_especie WHERE necesidad_id = $1 AND estado = ANY($2::text[])",
        [r.necesidadId, ["registrada", "validada", "en_transito", "entregada", "en_uso"]],
      )).rows[0].t);
      const disponible = Math.max(0, Number(n.cantidad) - usada);
      if (disponible <= 0) throw new ErrorEspecie(`«${n.descripcion}» ya está cubierto.`);
      if (cantidad > disponible) throw new ErrorEspecie(`Solo faltan ${disponible} de «${n.descripcion}».`);
      valor = cantidad * Number(n.valor_unitario);
      descripcion = (descripcionIn ? `${n.descripcion} (${descripcionIn})` : String(n.descripcion)).slice(0, 500);
    }
    const id = String((await c.query(
      `INSERT INTO donacion_especie (campana_id, donador_id, entregable_id, necesidad_id, descripcion, categoria, cantidad, valor_estimado,
                                     municipio, municipio_codigo, fecha_prevista, estado)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'registrada') RETURNING id`,
      [r.campanaId, d.id, r.entregableId ?? null, r.necesidadId ?? null, descripcion, categoria, cantidad, valor, municipio, codigo, r.fechaPrevista ?? null],
    )).rows[0].id);
    await c.query("INSERT INTO movimiento_custodia (donacion_id, estado, zona, usuario_id) VALUES ($1,'registrada',$2,$3)", [id, municipio, usuarioId]);
    await auditar(c, usuarioId, "especie:registrada", id);
    return id;
  });
}

export type AvanceInput = { zona?: string; detalle?: string; nota?: string; motivo?: string; valorValidado?: number; evidenciaSha256?: string; evidenciaKey?: string };

/**
 * Avanza la donación a `nuevo` respetando orden y permisos:
 * - validada / rechazada / entregada: solo RS. Rechazar y cancelar por RS exigen motivo.
 * - en_transito: el donador dueño o RS (con zona). cancelar: el donador dueño (antes de entregar) o RS.
 * - entregada exige que el grupo ya haya confirmado la recepción con evidencia (confirmarRecepcion).
 * - en_uso: el grupo dueño de la campaña.
 */
export async function avanzarDonacion(ex: Ejecutor, donacionId: string, nuevo: EstadoEspecie, actor: Actor, i: AvanceInput = {}): Promise<void> {
  await enTransaccion(ex, async (c) => {
    const f = (await c.query(
      `SELECT de.*, d.usuario_id AS donador_usuario, g.usuario_id AS grupo_usuario
         FROM donacion_especie de
         LEFT JOIN donador d ON d.id = de.donador_id
         JOIN campana ca ON ca.id = de.campana_id JOIN grupo g ON g.id = ca.grupo_id
        WHERE de.id = $1 FOR UPDATE OF de`, [donacionId],
    )).rows[0];
    if (!f) throw new ErrorEspecie("La donación no existe.");
    const actual = String(f.estado) as EstadoEspecie;
    if (!TRANSICIONES[actual]?.includes(nuevo)) throw new ErrorEspecie(`No se puede pasar de "${ETIQUETA_ESPECIE[actual]}" a "${ETIQUETA_ESPECIE[nuevo]}".`);

    const rs = esRS(actor.rol);
    const dueno = actor.rol === "donador" && f.donador_usuario === actor.usuarioId;
    const grupoDueno = actor.rol === "grupo" && f.grupo_usuario === actor.usuarioId;
    const motivo = limpiar(i.motivo);
    let zona = i.zona ? limpiar(i.zona).slice(0, 80) : null;
    let valorValidado: number | null = null;

    switch (nuevo) {
      case "validada": {
        if (!rs) throw new ErrorEspecie("Solo RS valida las donaciones.");
        valorValidado = i.valorValidado == null ? Number(f.valor_estimado) : Number(i.valorValidado);
        if (!Number.isFinite(valorValidado) || valorValidado <= 0) throw new ErrorEspecie("El valor validado debe ser mayor que cero.");
        break;
      }
      case "rechazada":
        if (!rs) throw new ErrorEspecie("Solo RS rechaza las donaciones.");
        if (motivo.length < 5) throw new ErrorEspecie("El motivo del rechazo es obligatorio (mínimo 5 caracteres).");
        break;
      case "en_transito":
        if (!rs && !dueno) throw new ErrorEspecie("Solo el donador o RS registran el tránsito.");
        if (!zona) throw new ErrorEspecie("Indica la zona general del movimiento.");
        break;
      case "entregada":
        if (!rs) throw new ErrorEspecie("Solo RS acepta la entrega.");
        if (f.recepcion_confirmada_en == null) throw new ErrorEspecie("El grupo receptor debe confirmar la recepción con evidencia.");
        zona = zona ?? (f.municipio as string | null);
        break;
      case "en_uso":
        if (!grupoDueno && !rs) throw new ErrorEspecie("Solo el grupo receptor marca la donación en uso.");
        break;
      case "cancelada":
        if (!rs && !dueno) throw new ErrorEspecie("Solo el donador o RS cancelan la donación.");
        if (motivo.length < 5) throw new ErrorEspecie("El motivo de la cancelación es obligatorio (mínimo 5 caracteres).");
        break;
      default:
        throw new ErrorEspecie("Estado no válido.");
    }

    await c.query(
      `UPDATE donacion_especie SET estado = $1, motivo = COALESCE($2, motivo), valor_validado = COALESCE($3, valor_validado) WHERE id = $4`,
      [nuevo, nuevo === "rechazada" || nuevo === "cancelada" ? motivo : null, valorValidado, donacionId],
    );
    await c.query(
      `INSERT INTO movimiento_custodia (donacion_id, estado, zona, detalle_privado, nota, evidencia_sha256, evidencia_key, usuario_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [donacionId, nuevo, zona, i.detalle ? limpiar(i.detalle).slice(0, 300) : null, i.nota ? limpiar(i.nota).slice(0, 300) : (motivo || null),
        i.evidenciaSha256 ?? null, i.evidenciaKey ?? null, actor.usuarioId],
    );
    await auditar(c, actor.usuarioId, `especie:${nuevo}`, donacionId);
  });
}

/** El grupo receptor confirma la recepción con evidencia (RF-54). La donación debe estar en tránsito. RS acepta después. */
export async function confirmarRecepcion(
  ex: Ejecutor, donacionId: string, usuarioId: string,
  e: { sha256: string; key: string; zona?: string; cumplePrivacidad: boolean },
): Promise<void> {
  if (!/^[0-9a-f]{64}$/i.test(e.sha256 ?? "")) throw new ErrorEspecie("La evidencia debe incluir su hash SHA-256.");
  if (!e.key) throw new ErrorEspecie("Falta el archivo de evidencia.");
  if (!e.cumplePrivacidad) throw new ErrorEspecie("Confirma que la evidencia cumple la política de privacidad (sin rostros identificables de menores ni datos personales).");
  await enTransaccion(ex, async (c) => {
    const f = (await c.query(
      `SELECT de.estado, de.recepcion_confirmada_en, g.usuario_id AS grupo_usuario
         FROM donacion_especie de JOIN campana ca ON ca.id = de.campana_id JOIN grupo g ON g.id = ca.grupo_id
        WHERE de.id = $1 FOR UPDATE OF de`, [donacionId],
    )).rows[0];
    if (!f) throw new ErrorEspecie("La donación no existe.");
    if (f.grupo_usuario !== usuarioId) throw new ErrorEspecie("Solo el grupo receptor confirma la recepción.");
    if (f.estado !== "en_transito") throw new ErrorEspecie("Solo se confirma la recepción de una donación en tránsito.");
    if (f.recepcion_confirmada_en != null) throw new ErrorEspecie("La recepción ya fue confirmada; espera la revisión de RS.");
    await c.query("UPDATE donacion_especie SET recepcion_confirmada_por = $1, recepcion_confirmada_en = now() WHERE id = $2", [usuarioId, donacionId]);
    await c.query(
      `INSERT INTO movimiento_custodia (donacion_id, estado, zona, nota, evidencia_sha256, evidencia_key, usuario_id)
       VALUES ($1,'en_transito',$2,'Recepción confirmada por el grupo',$3,$4,$5)`,
      [donacionId, e.zona ? limpiar(e.zona).slice(0, 80) : null, e.sha256.toLowerCase(), e.key, usuarioId],
    );
    await auditar(c, usuarioId, "especie:recepcion_confirmada", donacionId);
  });
}

/** RS devuelve la confirmación (evidencia insuficiente o con datos privados): el grupo puede volver a confirmar. */
export async function rechazarRecepcion(ex: Ejecutor, donacionId: string, actor: Actor, motivo: string): Promise<void> {
  if (!esRS(actor.rol)) throw new ErrorEspecie("Solo RS revisa la recepción.");
  const m = limpiar(motivo);
  if (m.length < 5) throw new ErrorEspecie("El motivo es obligatorio (mínimo 5 caracteres).");
  await enTransaccion(ex, async (c) => {
    const f = (await c.query("SELECT estado, recepcion_confirmada_en FROM donacion_especie WHERE id = $1 FOR UPDATE", [donacionId])).rows[0];
    if (!f) throw new ErrorEspecie("La donación no existe.");
    if (f.estado !== "en_transito" || f.recepcion_confirmada_en == null) throw new ErrorEspecie("No hay una recepción pendiente de revisar.");
    await c.query("UPDATE donacion_especie SET recepcion_confirmada_por = NULL, recepcion_confirmada_en = NULL WHERE id = $1", [donacionId]);
    await c.query(
      "INSERT INTO movimiento_custodia (donacion_id, estado, nota, usuario_id) VALUES ($1,'en_transito',$2,$3)",
      [donacionId, `Recepción devuelta por RS: ${m}`.slice(0, 300), actor.usuarioId],
    );
    await auditar(c, actor.usuarioId, "especie:recepcion_rechazada", donacionId);
  });
}

/** Clave del archivo de la última evidencia de recepción (para que RS la revise). */
export async function evidenciaRecepcion(ex: Consulta, donacionId: string): Promise<{ key: string; sha256: string } | null> {
  const r = (await ex.query(
    "SELECT evidencia_key, evidencia_sha256 FROM movimiento_custodia WHERE donacion_id = $1 AND evidencia_key IS NOT NULL ORDER BY fecha DESC, id DESC LIMIT 1", [donacionId],
  )).rows[0];
  return r ? { key: String(r.evidencia_key), sha256: String(r.evidencia_sha256) } : null;
}

export async function donacionEspecie(ex: Consulta, id: string): Promise<DonacionEspecie | null> {
  const r = (await ex.query("SELECT * FROM donacion_especie WHERE id = $1", [id])).rows[0];
  return r ? mapear(r) : null;
}

export async function donacionesDelDonador(ex: Consulta, usuarioId: string): Promise<DonacionEspecie[]> {
  const r = await ex.query(
    `SELECT de.* FROM donacion_especie de JOIN donador d ON d.id = de.donador_id
      WHERE d.usuario_id = $1 ORDER BY de.creada_en DESC`, [usuarioId],
  );
  return r.rows.map(mapear);
}

export type MovimientoDetallado = MovimientoCustodia & { detalle: string | null };

/**
 * Línea de tiempo de custodia. El detalle privado (sede, dirección) se incluye completo con `conDetalle`
 * (grupo y RS); con `detalleDe` (id de usuario) solo en los movimientos que ese usuario escribió (donador).
 * La vista pública nunca debe pedir ninguno de los dos.
 */
export async function movimientos(ex: Consulta, donacionId: string, opciones: { conDetalle?: boolean; detalleDe?: string } = {}): Promise<MovimientoDetallado[]> {
  const r = await ex.query(
    "SELECT estado, zona, nota, evidencia_sha256, usuario_id, fecha, detalle_privado FROM movimiento_custodia WHERE donacion_id = $1 ORDER BY fecha, id", [donacionId],
  );
  return r.rows.map((m) => ({
    estado: String(m.estado) as EstadoEspecie, zona: (m.zona as string | null) ?? null, nota: (m.nota as string | null) ?? null,
    evidenciaSha256: (m.evidencia_sha256 as string | null) ?? null, usuarioId: (m.usuario_id as string | null) ?? null, fecha: m.fecha as Date,
    detalle: opciones.conDetalle || (!!opciones.detalleDe && m.usuario_id === opciones.detalleDe) ? ((m.detalle_privado as string | null) ?? null) : null,
  }));
}

export type FilaEspecie = DonacionEspecie & { campanaTitulo: string; donador: string };

/** Listado con título de campaña y nombre del donador. Filtra por estados y/o por el usuario dueño. */
export async function listarEspecie(ex: Consulta, f: { estados?: EstadoEspecie[]; donadorUsuarioId?: string; grupoUsuarioId?: string } = {}): Promise<FilaEspecie[]> {
  const cond: string[] = [];
  const p: unknown[] = [];
  if (f.estados?.length) { p.push(f.estados); cond.push(`de.estado = ANY($${p.length}::text[])`); }
  if (f.donadorUsuarioId) { p.push(f.donadorUsuarioId); cond.push(`d.usuario_id = $${p.length}`); }
  if (f.grupoUsuarioId) { p.push(f.grupoUsuarioId); cond.push(`g.usuario_id = $${p.length}`); }
  const r = await ex.query(
    `SELECT de.*, ca.titulo AS campana_titulo, d.nombre_o_razon_social AS donador_nombre
       FROM donacion_especie de
       JOIN campana ca ON ca.id = de.campana_id
       JOIN grupo g ON g.id = ca.grupo_id
       LEFT JOIN donador d ON d.id = de.donador_id
      ${cond.length ? "WHERE " + cond.join(" AND ") : ""}
      ORDER BY de.creada_en DESC`, p,
  );
  return r.rows.map((x) => ({ ...mapear(x), campanaTitulo: String(x.campana_titulo), donador: String(x.donador_nombre ?? "—") }));
}

export const ESTADOS_PUBLICOS_ESPECIE: EstadoEspecie[] = ["validada", "en_transito", "entregada", "en_uso"];

export type EspeciePublica = {
  id: string;
  descripcion: string;
  categoria: string | null;
  cantidad: number;
  valor: number; // valor validado por RS (estimación, no verificada en cadena)
  municipio: string | null;
  estado: EstadoEspecie;
  historial: { estado: EstadoEspecie; zona: string | null; fecha: Date }[];
  anclas: AnclaEspecie[];
};

/**
 * Vista pública (sin sesión) de las donaciones en especie de una campaña. Solo las validadas en adelante.
 * Nunca incluye el nombre del donador, el detalle privado del lugar, las notas ni los archivos de evidencia.
 * El total va aparte: el valor en especie no se mezcla con los USDC.
 */
export async function especiePublica(ex: Consulta, campanaId: string): Promise<{ items: EspeciePublica[]; valorTotal: number }> {
  const r = await ex.query(
    `SELECT id, descripcion, categoria, cantidad, valor_validado, municipio, estado
       FROM donacion_especie WHERE campana_id = $1 AND estado = ANY($2::text[]) ORDER BY creada_en`,
    [campanaId, ESTADOS_PUBLICOS_ESPECIE],
  );
  const items: EspeciePublica[] = [];
  for (const x of r.rows) {
    const h = await ex.query("SELECT estado, zona, fecha FROM movimiento_custodia WHERE donacion_id = $1 AND estado = ANY($2::text[]) ORDER BY fecha, id", [x.id, ESTADOS_PUBLICOS_ESPECIE]);
    items.push({
      id: String(x.id), descripcion: String(x.descripcion), categoria: (x.categoria as string | null) ?? null, cantidad: Number(x.cantidad),
      valor: Number(x.valor_validado ?? 0), municipio: (x.municipio as string | null) ?? null, estado: String(x.estado) as EstadoEspecie,
      historial: h.rows.map((m) => ({ estado: String(m.estado) as EstadoEspecie, zona: (m.zona as string | null) ?? null, fecha: m.fecha as Date })),
      anclas: await anclasDeDonacion(ex, String(x.id)),
    });
  }
  return { items, valorTotal: items.reduce((s, i) => s + i.valor, 0) };
}

// ---------------- Ancla on-chain (issue #48; RF-55) ----------------
export type PasoAncla = "validacion" | "entrega";
export const CODIGO_PASO: Record<PasoAncla, string> = { validacion: "val", entrega: "ent" };
/** Misma forma que en src/lib/stellar/ancla.ts: renova:esp:<id corto>:<paso>:<AAAAMMDDThhmmZ>:<DANE>. */
export const RE_ETIQUETA = /^renova:esp:([0-9a-f]{8}):(val|ent):(\d{8}T\d{6}Z):(\d{5})$/;
const SIN_MUNICIPIO = "00000";
const ESTADO_DEL_PASO: Record<PasoAncla, EstadoEspecie> = { validacion: "validada", entrega: "entregada" };
const DESDE: Record<PasoAncla, EstadoEspecie[]> = {
  validacion: ["validada", "en_transito", "entregada", "en_uso"],
  entrega: ["entregada", "en_uso"],
};

/**
 * Registro que se resume en el hash: solo datos que ya son públicos (más el hash de la evidencia en la entrega),
 * y solo el historial hasta ese paso, para que el hash no cambie después. Nunca incluye donador, detalle ni notas.
 */
export async function registroParaAncla(ex: Consulta, donacionId: string, paso: PasoAncla): Promise<{ hash: string; municipioCodigo: string }> {
  const d = (await ex.query("SELECT * FROM donacion_especie WHERE id = $1", [donacionId])).rows[0];
  if (!d) throw new ErrorEspecie("La donación no existe.");
  const movs = (await ex.query(
    "SELECT estado, zona, fecha, evidencia_sha256 FROM movimiento_custodia WHERE donacion_id = $1 ORDER BY fecha, id", [donacionId],
  )).rows;
  const corte = movs.findIndex((m) => m.estado === ESTADO_DEL_PASO[paso]);
  if (corte < 0) throw new ErrorEspecie("La donación aún no llegó a ese paso.");
  const hasta = movs.slice(0, corte + 1);
  const publicos = hasta.filter((m) => ESTADOS_PUBLICOS_ESPECIE.includes(String(m.estado) as EstadoEspecie));
  const evidencia = paso === "entrega" ? ([...hasta].reverse().find((m) => m.evidencia_sha256)?.evidencia_sha256 ?? null) : null;
  const registro = {
    v: 1, id: String(d.id), campana: String(d.campana_id), descripcion: String(d.descripcion), categoria: d.categoria ?? null,
    cantidad: Number(d.cantidad), valor: Number(d.valor_validado ?? 0), municipio: d.municipio ?? null, paso,
    historial: publicos.map((m) => ({ estado: String(m.estado), zona: m.zona ?? null, fecha: new Date(m.fecha as string).toISOString() })),
    evidencia,
  };
  return { hash: createHash("sha256").update(JSON.stringify(registro)).digest("hex"), municipioCodigo: (d.municipio_codigo as string | null) ?? SIN_MUNICIPIO };
}

export type AnclaEspecie = { paso: PasoAncla; etiqueta: string; hash: string; txHash: string; coincide: boolean };

export async function anclasDeDonacion(ex: Consulta, donacionId: string): Promise<AnclaEspecie[]> {
  const r = await ex.query("SELECT paso, etiqueta, hash_registro, tx_hash FROM ancla_especie WHERE donacion_id = $1 ORDER BY creada_en", [donacionId]);
  const out: AnclaEspecie[] = [];
  for (const a of r.rows) {
    const paso = String(a.paso) as PasoAncla;
    let coincide = false;
    try { coincide = (await registroParaAncla(ex, donacionId, paso)).hash === a.hash_registro; } catch { /* sin registro */ }
    out.push({ paso, etiqueta: String(a.etiqueta), hash: String(a.hash_registro), txHash: String(a.tx_hash), coincide });
  }
  return out;
}

/** Comprobaciones antes de armar o enviar el ancla. Devuelve lo que la etiqueta y el hash deben contener. */
export async function datosParaAncla(ex: Consulta, donacionId: string, paso: PasoAncla, actor: Actor): Promise<{ hash: string; municipioCodigo: string }> {
  if (!esRS(actor.rol)) throw new ErrorEspecie("Solo RS ancla las donaciones en la cadena.");
  if (paso !== "validacion" && paso !== "entrega") throw new ErrorEspecie("Paso no válido.");
  const d = (await ex.query("SELECT estado FROM donacion_especie WHERE id = $1", [donacionId])).rows[0];
  if (!d) throw new ErrorEspecie("La donación no existe.");
  if (!DESDE[paso].includes(String(d.estado) as EstadoEspecie)) throw new ErrorEspecie("La donación aún no llegó a ese paso.");
  const ya = (await ex.query("SELECT 1 FROM ancla_especie WHERE donacion_id = $1 AND paso = $2", [donacionId, paso])).rows[0];
  if (ya) throw new ErrorEspecie("Este paso ya tiene su ancla en la cadena.");
  return registroParaAncla(ex, donacionId, paso);
}

/** Guarda el ancla ya enviada a la red. Revalida la etiqueta y el hash contra el registro actual. */
export async function registrarAncla(ex: Ejecutor, donacionId: string, paso: PasoAncla, a: { etiqueta: string; hash: string; txHash: string }, actor: Actor): Promise<void> {
  const esperado = await datosParaAncla(ex, donacionId, paso, actor);
  const m = RE_ETIQUETA.exec(a.etiqueta);
  if (!m || m[1] !== donacionId.replace(/-/g, "").slice(0, 8) || m[2] !== CODIGO_PASO[paso] || m[4] !== esperado.municipioCodigo) throw new ErrorEspecie("La etiqueta no corresponde a esta donación.");
  if (a.hash !== esperado.hash) throw new ErrorEspecie("El hash no coincide con el registro de la donación.");
  if (!/^[0-9a-f]{64}$/i.test(a.txHash)) throw new ErrorEspecie("Hash de transacción inválido.");
  await enTransaccion(ex, async (c) => {
    try {
      await c.query("INSERT INTO ancla_especie (donacion_id, paso, etiqueta, hash_registro, tx_hash) VALUES ($1,$2,$3,$4,$5)", [donacionId, paso, a.etiqueta, a.hash, a.txHash.toLowerCase()]);
    } catch {
      throw new ErrorEspecie("Este paso ya tiene su ancla en la cadena.");
    }
    await auditar(c, actor.usuarioId, `especie:ancla_${CODIGO_PASO[paso]}`, donacionId);
  });
}

// ---- Alertas de donaciones demoradas (RF-57) ----

export const DIAS_ALERTA_DEFECTO = 15;
export type EspecieDemorada = {
  id: string; descripcion: string; campanaTitulo: string; estado: "validada" | "en_transito"; desde: Date; dias: number; umbral: number;
};

async function umbral(ex: Consulta, clave: string): Promise<number> {
  const v = Number((await ex.query("SELECT valor FROM parametro WHERE clave = $1", [clave])).rows[0]?.valor);
  return Number.isInteger(v) && v >= 1 ? v : DIAS_ALERTA_DEFECTO;
}

/**
 * Donaciones validadas o en tránsito sin movimiento por más días que el umbral (parámetros
 * dias_alerta_validada y dias_alerta_transito; 15 si no existen). Del más atrasado al menos.
 */
export async function donacionesDemoradas(ex: Consulta, ahora: Date = new Date()): Promise<EspecieDemorada[]> {
  const [uT, uV] = await Promise.all([umbral(ex, "dias_alerta_transito"), umbral(ex, "dias_alerta_validada")]);
  const r = await ex.query(
    `SELECT de.id, de.descripcion, de.estado, ca.titulo,
            COALESCE((SELECT max(m.fecha) FROM movimiento_custodia m WHERE m.donacion_id = de.id), de.creada_en) AS desde
       FROM donacion_especie de JOIN campana ca ON ca.id = de.campana_id
      WHERE de.estado IN ('validada','en_transito')`,
  );
  return r.rows
    .map((f) => {
      const estado = f.estado as "validada" | "en_transito";
      const desde = f.desde as Date;
      return {
        id: String(f.id), descripcion: String(f.descripcion), campanaTitulo: String(f.titulo), estado, desde,
        dias: Math.floor((ahora.getTime() - new Date(desde).getTime()) / 86400000), umbral: estado === "en_transito" ? uT : uV,
      };
    })
    .filter((d) => d.dias > d.umbral)
    .sort((a, b) => b.dias - a.dias);
}

// ---- Constancia de donación en especie (RF-58) ----

export type ConstanciaEspecie = {
  id: string; descripcion: string; categoria: string | null; cantidad: number; valorEstimado: number | null; valorValidado: number | null;
  municipio: string | null; estado: "entregada" | "en_uso"; campana: string; organizacion: string; donador: string;
  registradaEn: Date; entregadaEn: Date | null; anclas: AnclaEspecie[];
};

/**
 * Datos de la constancia; null si la donación no está Entregada o En uso, o si `soloDonadorUsuarioId`
 * se indica y la donación no es de ese donador. No incluye el detalle privado del lugar ni notas.
 */
export async function datosConstancia(ex: Consulta, id: string, soloDonadorUsuarioId?: string): Promise<ConstanciaEspecie | null> {
  const d = await donacionEspecie(ex, id);
  if (!d || (d.estado !== "entregada" && d.estado !== "en_uso")) return null;
  const r = (await ex.query(
    `SELECT ca.titulo, g.nombre_organizacion, dn.nombre_o_razon_social AS donador, dn.usuario_id AS donador_usuario
       FROM donacion_especie de JOIN campana ca ON ca.id = de.campana_id JOIN grupo g ON g.id = ca.grupo_id
       LEFT JOIN donador dn ON dn.id = de.donador_id WHERE de.id = $1`, [id],
  )).rows[0];
  if (!r) return null;
  if (soloDonadorUsuarioId && r.donador_usuario !== soloDonadorUsuarioId) return null;
  const mov = await movimientos(ex, id);
  const ent = mov.find((m) => m.estado === "entregada");
  return {
    id: d.id, descripcion: d.descripcion, categoria: d.categoria, cantidad: d.cantidad, valorEstimado: d.valorEstimado, valorValidado: d.valorValidado,
    municipio: d.municipio, estado: d.estado, campana: String(r.titulo), organizacion: String(r.nombre_organizacion), donador: String(r.donador ?? "—"),
    registradaEn: d.creadaEn, entregadaEn: ent?.fecha ?? null, anclas: await anclasDeDonacion(ex, id),
  };
}
