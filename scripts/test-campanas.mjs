import { PGlite } from "@electric-sql/pglite";
import { migrate, seed } from "./lib/db.mjs";
import { crearBorrador, actualizarCampana, cambiarEstado, enviarARevision, publicarCampana, listarCampanasPublicas } from "../src/lib/dominio/campanas.ts";

const pg = new PGlite();
const client = {
  async query(sql, params) {
    if (params && params.length) return pg.query(sql, params);
    const res = await pg.exec(sql);
    return res[res.length - 1] ?? { rows: [] };
  },
};
await migrate(client);
const ins = async (sql, p) => (await pg.query(sql, p)).rows[0];
const u = await ins("INSERT INTO usuario (wallet, rol, nombre) VALUES ('GU1','grupo','G') RETURNING id", []);
const rs = await ins("INSERT INTO usuario (wallet, rol, nombre) VALUES ('GU2','admin','RS') RETURNING id", []);
const g = await ins("INSERT INTO grupo (usuario_id, nombre_organizacion, estado_habilitacion) VALUES ($1,'Org','habilitado') RETURNING id", [u.id]);
const u3 = await ins("INSERT INTO usuario (wallet, rol, nombre) VALUES ('GU3','grupo','G3') RETURNING id", []);
const g3 = await ins("INSERT INTO grupo (usuario_id, nombre_organizacion) VALUES ($1,'Org3') RETURNING id", [u3.id]);
await client.query("INSERT INTO parametro (clave, valor) VALUES ('presupuesto_minimo','500000') ON CONFLICT (clave) DO NOTHING");
await client.query("INSERT INTO parametro (clave, valor) VALUES ('tasa_cop_usdc','4000') ON CONFLICT (clave) DO NOTHING");

const OK = { titulo: "Huerta", descripcion: "d", meta: 10, presupuesto: 1000000, entregables: ["Informe"], hitos: [{ descripcion: "a", monto: 500000 }, { descripcion: "b", monto: 250000 }, { descripcion: "c", monto: 250000 }] };
const res = [];
async function check(n, fn) { try { await fn(); res.push([true, n]); } catch (e) { res.push([false, `${n} -> ${e.message}`]); } }
async function rechaza(n, fn, re) {
  await check(n, async () => {
    try { await fn(); } catch (e) { if (re && !re.test(e.message)) throw new Error(`mensaje inesperado: ${e.message}`); return; }
    throw new Error("debía fallar");
  });
}
const estado = async (id) => (await pg.query("SELECT estado FROM campana WHERE id=$1", [id])).rows[0].estado;

let id;
await check("crear borrador", async () => { id = await crearBorrador(client, g.id, OK, u.id); if ((await estado(id)) !== "borrador") throw new Error("estado"); });
await rechaza("grupo no habilitado no crea", () => crearBorrador(client, g3.id, OK, u3.id), /habilitada/);
await rechaza("grupo con sello revocado no crea campañas nuevas", async () => {
  await pg.query("UPDATE grupo SET estado_habilitacion='revocado' WHERE id=$1", [g.id]);
  try { await crearBorrador(client, g.id, OK, u.id); }
  finally { await pg.query("UPDATE grupo SET estado_habilitacion='habilitado' WHERE id=$1", [g.id]); }
}, /revocado/);
await check("editar borrador reemplaza hitos", async () => {
  await actualizarCampana(client, id, { ...OK, hitos: [{ descripcion: "x", monto: 1000000 }] });
  const n = (await pg.query("SELECT count(*)::int n FROM hito WHERE campana_id=$1", [id])).rows[0].n;
  if (n !== 1) throw new Error("hitos " + n);
});
await rechaza("suma de hitos distinta (faltan)", async () => {
  await actualizarCampana(client, id, { ...OK, hitos: [{ descripcion: "x", monto: 900000 }] });
  await cambiarEstado(client, id, "subida", "grupo", u.id);
}, /faltan 100\.000 COP/);
await rechaza("suma de hitos distinta (sobran)", async () => {
  await actualizarCampana(client, id, { ...OK, hitos: [{ descripcion: "x", monto: 1100000 }] });
  await cambiarEstado(client, id, "subida", "grupo", u.id);
}, /sobran 100\.000 COP/);
await rechaza("presupuesto bajo el mínimo", async () => {
  await actualizarCampana(client, id, { ...OK, presupuesto: 400000, hitos: [{ descripcion: "x", monto: 400000 }] });
  await cambiarEstado(client, id, "subida", "grupo", u.id);
}, /al menos 500\.000 COP/);
await rechaza("sin entregables", async () => {
  await actualizarCampana(client, id, { ...OK, entregables: [] });
  await cambiarEstado(client, id, "subida", "grupo", u.id);
}, /entregable/);
await check("subir válida", async () => { await actualizarCampana(client, id, OK); await cambiarEstado(client, id, "subida", "grupo", u.id); });
await check("subida → en_revision", () => cambiarEstado(client, id, "en_revision", "grupo", u.id));
await rechaza("editar bloqueado en en_revision", () => actualizarCampana(client, id, OK), /no se puede editar/);
await rechaza("transición inválida en_revision→borrador", () => cambiarEstado(client, id, "borrador", "grupo", u.id), /no permitida/);
await rechaza("grupo no puede aprobar", () => cambiarEstado(client, id, "aprobada", "grupo", u.id), /Solo/);
await rechaza("rechazada exige observaciones", () => cambiarEstado(client, id, "rechazada", "rs", rs.id, "  "), /observaciones/);
await rechaza("descartada exige motivo", () => cambiarEstado(client, id, "descartada", "rs", rs.id), /motivo/);
await rechaza("RS no puede pasar en_revision→corregida", () => cambiarEstado(client, id, "corregida", "rs", rs.id, "x"), /no permitida/);
await check("RS rechaza con observaciones", () => cambiarEstado(client, id, "rechazada", "rs", rs.id, "Detalla el hito 2"));
await check("editar en rechazada", () => actualizarCampana(client, id, { ...OK, titulo: "Huerta v2" }));
await rechaza("reenvío rechazada→corregida valida de nuevo", async () => {
  await actualizarCampana(client, id, { ...OK, hitos: [{ descripcion: "x", monto: 900000 }] });
  await enviarARevision(client, id, u.id);
}, /faltan/);
await check("reenviar rechazada→corregida", async () => {
  await actualizarCampana(client, id, { ...OK, titulo: "Huerta v2" });
  await enviarARevision(client, id, u.id);
  if ((await estado(id)) !== "corregida") throw new Error("estado " + await estado(id));
});
await rechaza("editar bloqueado en corregida", () => actualizarCampana(client, id, OK), /no se puede editar/);
await rechaza("corregida no vuelve a en_revision", () => cambiarEstado(client, id, "en_revision", "grupo", u.id), /no permitida/);
await check("RS rechaza de nuevo desde corregida", () => cambiarEstado(client, id, "rechazada", "rs", rs.id, "Aún falta detalle"));
await check("reenviar otra vez", () => enviarARevision(client, id, u.id));
await check("RS aprueba desde corregida", async () => { await cambiarEstado(client, id, "aprobada", "rs", rs.id); if ((await estado(id)) !== "aprobada") throw new Error("estado"); });
await rechaza("aprobada no vuelve atrás", () => cambiarEstado(client, id, "en_revision", "grupo", u.id), /no permitida/);
await rechaza("aprobada no se edita", () => actualizarCampana(client, id, OK), /no se puede editar/);
await check("historial completo", async () => {
  const h = (await pg.query("SELECT estado_anterior a, estado_nuevo n, comentario c FROM historial_estado WHERE campana_id=$1", [id])).rows;
  const set = h.map((x) => `${x.a ?? "-"}>${x.n}`);
  for (const t of ["->borrador", "borrador>subida", "subida>en_revision", "en_revision>rechazada", "rechazada>corregida", "corregida>rechazada", "corregida>aprobada"])
    if (!set.includes(t)) throw new Error(`falta ${t}: ${set.join(", ")}`);
  if (!h.some((x) => x.c === "Detalla el hito 2")) throw new Error("falta comentario");
});

// Descarte
await check("RS descarta desde en_revision (final)", async () => {
  const d = await crearBorrador(client, g.id, OK, u.id);
  await enviarARevision(client, d, u.id);
  await cambiarEstado(client, d, "descartada", "rs", rs.id, "No cumple");
  if ((await estado(d)) !== "descartada") throw new Error("estado");
  try { await cambiarEstado(client, d, "en_revision", "grupo", u.id); } catch { return; }
  throw new Error("descartada debía ser final");
});

// Publicación
const dias = (n) => new Date(Date.now() + n * 86400000);
await rechaza("publicar solo desde aprobada", async () => {
  const p = await crearBorrador(client, g.id, OK, u.id);
  await publicarCampana(client, p, rs.id, dias(30));
}, /aprobada/);
await rechaza("plazo en el pasado", () => publicarCampana(client, id, rs.id, dias(-1)), /futura/);
await rechaza("plazo mayor a 180 días", () => publicarCampana(client, id, rs.id, dias(181)), /180/);
await rechaza("plazo inválido", () => publicarCampana(client, id, rs.id, new Date("x")), /válida/);
await check("publicar congela tasa y registra historial", async () => {
  await publicarCampana(client, id, rs.id, dias(60));
  const c = (await pg.query("SELECT estado, tasa_cop_usdc t, plazo_financiacion p, publicada_en pe FROM campana WHERE id=$1", [id])).rows[0];
  if (c.estado !== "publicada" || Number(c.t) !== 4000 || !c.p || !c.pe) throw new Error(JSON.stringify(c));
  await pg.query("UPDATE parametro SET valor='5000' WHERE clave='tasa_cop_usdc'");
  const t = Number((await pg.query("SELECT tasa_cop_usdc t FROM campana WHERE id=$1", [id])).rows[0].t);
  await pg.query("UPDATE parametro SET valor='4000' WHERE clave='tasa_cop_usdc'");
  if (t !== 4000) throw new Error("la tasa no quedó congelada");
  const h = (await pg.query("SELECT 1 FROM historial_estado WHERE campana_id=$1 AND estado_anterior='aprobada' AND estado_nuevo='publicada'", [id])).rows;
  if (!h.length) throw new Error("sin historial");
});
await check("la bitácora registra quién cambió el estado de la campaña y quién la publicó", async () => {
  const a = (await pg.query("SELECT accion, usuario_id FROM auditoria WHERE entidad = 'campana' AND entidad_id = $1", [id])).rows;
  const pub = a.find((x) => x.accion === "campana:publicada");
  if (!pub || pub.usuario_id !== rs.id) throw new Error("falta campana:publicada por RS");
  if (!a.some((x) => x.accion === "campana:subida" && x.usuario_id === u.id)) throw new Error("falta campana:subida por el grupo");
});
await rechaza("publicada no se publica dos veces", () => publicarCampana(client, id, rs.id, dias(30)), /aprobada/);
await check("listado público: solo publicada/en_ejecucion y sin contacto", async () => {
  await pg.query("UPDATE usuario SET contacto='secreto@x.co' WHERE id=$1", [u.id]);
  const rows = await listarCampanasPublicas(client);
  if (rows.length !== 1 || rows[0].id !== id) throw new Error("filas " + rows.length);
  if (JSON.stringify(rows).includes("secreto") || "contacto" in rows[0]) throw new Error("expone contacto");
  if (rows[0].nombre_organizacion !== "Org") throw new Error("organización");
});
await check("enviarARevision desde borrador (2 pasos)", async () => {
  const id2 = await crearBorrador(client, g.id, OK, u.id);
  await enviarARevision(client, id2, u.id);
  if ((await estado(id2)) !== "en_revision") throw new Error("estado");
});

// RF-45: línea temática y ODS (#77)
const CLAS = async (idc) => (await pg.query("SELECT linea_tematica, ods FROM campana WHERE id=$1", [idc])).rows[0];
let idc;
await check("clasificación: se guarda línea y ODS (ordenados, sin repetir)", async () => {
  idc = await crearBorrador(client, g.id, { ...OK, lineaTematica: "Economía circular", ods: ["12", "4", "12", "17"] }, u.id);
  const r = await CLAS(idc);
  if (r.linea_tematica !== "Economía circular" || r.ods.join() !== "4,12,17") throw new Error(JSON.stringify(r));
});
await check("clasificación: es opcional (sin datos queda vacía)", async () => {
  const d = await crearBorrador(client, g.id, OK, u.id);
  const r = await CLAS(d);
  if (r.linea_tematica !== null || r.ods !== null) throw new Error(JSON.stringify(r));
});
await rechaza("clasificación: rechaza una línea que no es de la fundación", () => crearBorrador(client, g.id, { ...OK, lineaTematica: "Minería" }, u.id), /línea temática/);
await rechaza("clasificación: rechaza un ODS fuera de los de la fundación", () => crearBorrador(client, g.id, { ...OK, ods: ["4", "9"] }, u.id), /ODS/);
await check("clasificación: se puede cambiar y quitar al editar", async () => {
  await actualizarCampana(client, idc, { ...OK, lineaTematica: "Conservación", ods: ["13"] });
  let r = await CLAS(idc);
  if (r.linea_tematica !== "Conservación" || r.ods.join() !== "13") throw new Error(JSON.stringify(r));
  await actualizarCampana(client, idc, { ...OK, lineaTematica: null, ods: [] });
  r = await CLAS(idc);
  if (r.linea_tematica !== null || r.ods !== null) throw new Error(JSON.stringify(r));
});
await rechaza("clasificación: la base también rechaza valores inválidos", () => pg.query("UPDATE campana SET ods='{9}' WHERE id=$1", [idc]), /check|constraint/i);

// Carreras entre guardar y enviar: se inyecta un cambio "de otra petición" en un punto exacto.
function conCarrera(cuando, inyectar, antes = false) {
  const w = {
    disparada: false,
    async query(sql, params) {
      const toca = !w.disparada && cuando.test(sql);
      if (toca) w.disparada = true;
      if (toca && antes) await inyectar();
      const r = await client.query(sql, params);
      if (toca && !antes) await inyectar();
      return r;
    },
  };
  return w;
}
const contenido = async (idc) => JSON.stringify([
  (await pg.query("SELECT titulo, descripcion, meta, presupuesto FROM campana WHERE id=$1", [idc])).rows,
  (await pg.query("SELECT descripcion FROM entregable WHERE campana_id=$1 ORDER BY id", [idc])).rows,
  (await pg.query("SELECT id, descripcion, monto FROM hito WHERE campana_id=$1 ORDER BY orden", [idc])).rows,
]);
const rastro = async (idc) => (await pg.query("SELECT (SELECT count(*) FROM historial_estado WHERE campana_id=$1)::int h, (SELECT count(*) FROM auditoria WHERE entidad='campana' AND entidad_id=$1)::int a", [idc])).rows[0];
async function falla(fn, re) {
  try { await fn(); } catch (e) { if (!re.test(e.message)) throw new Error(`mensaje inesperado: ${e.message}`); return; }
  throw new Error("debía fallar");
}
await check("carrera: si se envía mientras se guarda, no cambia el contenido ni los hitos", async () => {
  const d = await crearBorrador(client, g.id, OK, u.id);
  const antes = await contenido(d);
  const w = conCarrera(/^SELECT estado FROM campana/, () => pg.query("UPDATE campana SET estado='en_revision' WHERE id=$1", [d]));
  await falla(() => actualizarCampana(w, d, { ...OK, titulo: "Otro", entregables: ["Otro"], hitos: [{ descripcion: "z", monto: 1 }] }), /cambió de estado/);
  if (!w.disparada) throw new Error("no se inyectó la carrera");
  if ((await estado(d)) !== "en_revision") throw new Error("estado " + await estado(d));
  if ((await contenido(d)) !== antes) throw new Error("el contenido cambió");
});
for (const [desde, hacia] of [["borrador", "subida"], ["subida", "en_revision"], ["rechazada", "corregida"]]) {
  await check(`carrera: contenido inválido guardado justo antes de ${desde}→${hacia} no se envía`, async () => {
    const d = await crearBorrador(client, g.id, OK, u.id);
    await pg.query("UPDATE campana SET estado=$2 WHERE id=$1", [d, desde]);
    const antes = await rastro(d);
    // Antes del BEGIN: el guardado ajeno queda confirmado y no lo revierte el ROLLBACK.
    const w = conCarrera(/^BEGIN/, () => pg.query("DELETE FROM hito WHERE campana_id=$1 AND orden=1", [d]), true);
    await falla(() => cambiarEstado(w, d, hacia, "grupo", u.id), /faltan 500\.000 COP/);
    if (!w.disparada) throw new Error("no se inyectó la carrera");
    if ((await estado(d)) !== desde) throw new Error("estado " + await estado(d));
    const n = (await pg.query("SELECT count(*)::int n FROM hito WHERE campana_id=$1", [d])).rows[0].n;
    if (n !== 2) throw new Error("hitos " + n);
    if (JSON.stringify(await rastro(d)) !== JSON.stringify(antes)) throw new Error("quedó historial o auditoría");
  });
}

let fallos = 0;
for (const [ok, n] of res) { console.log(`${ok ? "OK  " : "FAIL"} ${n}`); if (!ok) fallos++; }
console.log(`\n${res.length - fallos}/${res.length} pruebas correctas`);
process.exit(fallos ? 1 : 0);
