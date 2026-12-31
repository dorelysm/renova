import { PGlite } from "@electric-sql/pglite";
import { migrate } from "./lib/db.mjs";
import { registrarEvidencia, revisarHito, verificarHitoSubible, validarArchivo, detectarTipo, MAX_PENDIENTES } from "../src/lib/dominio/evidencias.ts";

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
const u1 = await ins("INSERT INTO usuario (wallet, rol, nombre) VALUES ('GE1','grupo','G1') RETURNING id", []);
const u2 = await ins("INSERT INTO usuario (wallet, rol, nombre) VALUES ('GE2','grupo','G2') RETURNING id", []);
const rs = await ins("INSERT INTO usuario (wallet, rol, nombre) VALUES ('GE3','admin','RS') RETURNING id", []);
const g1 = await ins("INSERT INTO grupo (usuario_id, nombre_organizacion, estado_habilitacion) VALUES ($1,'O1','habilitado') RETURNING id", [u1.id]);
const g2 = await ins("INSERT INTO grupo (usuario_id, nombre_organizacion, estado_habilitacion) VALUES ($1,'O2','habilitado') RETURNING id", [u2.id]);
const camp = (g, e) => ins("INSERT INTO campana (grupo_id, titulo, meta, presupuesto, estado) VALUES ($1,'C',1,1000,$2) RETURNING id", [g, e]);
const c1 = await camp(g1.id, "en_ejecucion");
const cBorr = await camp(g1.id, "borrador");
const hito = (c, o) => ins("INSERT INTO hito (campana_id, orden, descripcion, monto) VALUES ($1,$2,'h',500) RETURNING id", [c, o]);
const h1 = await hito(c1.id, 1);
const hB = await hito(cBorr.id, 1);
const estadoH = async (id) => (await pg.query("SELECT estado FROM hito WHERE id=$1", [id])).rows[0].estado;

const pend = async (id) => (await pg.query("SELECT id FROM evidencia WHERE hito_id=$1 AND estado='enviada'", [id])).rows.map((r) => r.id);
const X = "00000000-0000-4000-8000-000000000000";

const res = [];
async function check(n, fn) { try { await fn(); res.push([true, n]); } catch (e) { res.push([false, `${n} -> ${e.message}`]); } }
async function rechaza(n, fn, re) {
  await check(n, async () => {
    try { await fn(); } catch (e) { if (re && !re.test(e.message)) throw new Error(`mensaje inesperado: ${e.message}`); return; }
    throw new Error("debía fallar");
  });
}
const ev = (hitoId, usuarioId, extra = {}) => ({ hitoId, usuarioId, archivoKey: "evidencias/x/y/z.jpg", sha256: "ab", descripcion: "foto", cumplePrivacidad: true, ...extra });

await check("magic bytes y sha256", () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
  const v = validarArchivo(png);
  if (v.ext !== "png" || v.sha256.length !== 64) throw new Error("png");
  if (detectarTipo(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 1]))?.ext !== "pdf") throw new Error("pdf");
});
await rechaza("tipo no permitido", async () => validarArchivo(new TextEncoder().encode("<script>alert(1)</script>")), /Formato/);
await rechaza("más de 5 MB", async () => { const b = new Uint8Array(5 * 1024 * 1024 + 1); b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff; validarArchivo(b); }, /5 MB/);
await rechaza("otro grupo no puede subir", () => registrarEvidencia(client, ev(h1.id, u2.id)), /no encontrado/);
await rechaza("verificar: otro grupo", () => verificarHitoSubible(client, h1.id, u2.id), /no encontrado/);
await rechaza("campaña en borrador no admite", () => registrarEvidencia(client, ev(hB.id, u1.id)), /aún no admite/);
await rechaza("exige confirmar privacidad", () => registrarEvidencia(client, ev(h1.id, u1.id, { cumplePrivacidad: false })), /privacidad/);
await rechaza("exige descripción", () => registrarEvidencia(client, ev(h1.id, u1.id, { descripcion: " " })), /descripción/);
await rechaza("no se puede revisar sin evidencia", () => revisarHito(client, h1.id, "aprobar", rs.id, [X]), /pendiente de revisión/);
await check("subir evidencia → evidencia_enviada", async () => { await registrarEvidencia(client, ev(h1.id, u1.id)); if ((await estadoH(h1.id)) !== "evidencia_enviada") throw new Error("estado"); });
await rechaza("rechazar exige comentario", () => revisarHito(client, h1.id, "rechazar", rs.id, [X], "  "), /motivo/);
await check("rechazar → pendiente y evidencia rechazada", async () => {
  await revisarHito(client, h1.id, "rechazar", rs.id, await pend(h1.id), "Se ven rostros");
  if ((await estadoH(h1.id)) !== "pendiente") throw new Error("hito");
  const e = (await pg.query("SELECT estado, motivo_rechazo FROM evidencia WHERE hito_id=$1", [h1.id])).rows[0];
  if (e.estado !== "rechazada" || e.motivo_rechazo !== "Se ven rostros") throw new Error("evidencia");
});
await check("nueva evidencia tras rechazo", () => registrarEvidencia(client, ev(h1.id, u1.id)));
const vistas = await pend(h1.id);
await registrarEvidencia(client, ev(h1.id, u1.id));
const h2 = await hito(c1.id, 2);
await registrarEvidencia(client, ev(h2.id, u1.id));
const actuales = await pend(h1.id);
const ajena = (await pend(h2.id))[0];
const rechazada = (await pg.query("SELECT id FROM evidencia WHERE hito_id=$1 AND estado='rechazada'", [h1.id])).rows[0].id;
const foto = async () => JSON.stringify([
  (await pg.query("SELECT id, estado, aprobado_por FROM hito ORDER BY id")).rows,
  (await pg.query("SELECT id, estado, revisor_id, motivo_rechazo FROM evidencia ORDER BY id")).rows,
  (await pg.query("SELECT count(*)::int n FROM auditoria")).rows,
]);
const antes = await foto();
for (const [n, ids] of [
  ["archivo subido después de cargar la página", vistas], ["subconjunto", [actuales[1]]], ["id de otro hito", [...actuales, ajena]],
  ["id ya rechazado", [...actuales, rechazada]], ["id repetido", [actuales[0], actuales[0]]], ["id mal formado", ["x' OR 1=1"]],
  ["lista vacía", []], ["sin lista", undefined],
  ["id que no es texto", [actuales[0], 123]], ["ids que no son lista", actuales[0]], ["id ajeno con la misma cantidad", [actuales[0], ajena]],
]) {
  for (const d of ["aprobar", "rechazar"]) await rechaza(`${d}: ${n} → pide recargar`, () => revisarHito(client, h1.id, d, rs.id, ids, "motivo"), /Recarga la página/);
}
const sinDb = { query: async () => { throw new Error("tocó la base"); } };
const demasiados = Array.from({ length: 501 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
for (const d of ["aprobar", "rechazar"]) await rechaza(`${d}: lista demasiado grande → se rechaza sin tocar la base`, () => revisarHito(sinDb, h1.id, d, rs.id, demasiados, "motivo"), /Recarga la página/);
await check("los rechazos por lista no cambian nada", async () => { if ((await foto()) !== antes) throw new Error("cambió"); });
await check("aprobar → hito aprobado", async () => {
  await revisarHito(client, h1.id, "aprobar", rs.id, actuales);
  if ((await estadoH(h1.id)) !== "aprobado") throw new Error("hito");
  const h = (await pg.query("SELECT aprobado_por FROM hito WHERE id=$1", [h1.id])).rows[0];
  if (h.aprobado_por !== rs.id) throw new Error("aprobado_por");
});
await check("aprobar afecta solo los archivos vistos, con el revisor", async () => {
  const e = (await pg.query("SELECT id, estado, revisor_id FROM evidencia")).rows;
  const de = (id) => e.find((x) => x.id === id);
  if (!actuales.every((id) => de(id).estado === "aprobada" && de(id).revisor_id === rs.id)) throw new Error("vistas");
  if (de(rechazada).estado !== "rechazada" || de(ajena).estado !== "enviada") throw new Error("otras");
});
await check("la bitácora registra el rechazo y la aprobación de la evidencia con el revisor", async () => {
  const a = (await pg.query("SELECT accion, usuario_id FROM auditoria WHERE entidad = 'hito' AND entidad_id = $1 AND accion LIKE 'evidencia:%' ORDER BY fecha, accion", [h1.id])).rows;
  if (a.length !== 2 || !a.every((x) => x.usuario_id === rs.id)) throw new Error(JSON.stringify(a));
  if (!a.some((x) => x.accion === "evidencia:rechazada") || !a.some((x) => x.accion === "evidencia:aprobada")) throw new Error("acciones " + JSON.stringify(a));
});
await rechaza("hito aprobado no admite más evidencia", () => registrarEvidencia(client, ev(h1.id, u1.id)), /ya fue aprobado/);
await rechaza("no se revisa dos veces", () => revisarHito(client, h1.id, "aprobar", rs.id, [X]), /pendiente de revisión/);
const h3 = await hito(c1.id, 3);
for (let i = 0; i < MAX_PENDIENTES; i++) await registrarEvidencia(client, ev(h3.id, u1.id));
await rechaza("tope de pendientes: antes del bucket", () => verificarHitoSubible(client, h3.id, u1.id), /en revisión/);
await rechaza("tope de pendientes: al registrar", () => registrarEvidencia(client, ev(h3.id, u1.id)), /en revisión/);

let fallos = 0;
for (const [ok, n] of res) { console.log(`${ok ? "OK  " : "FAIL"} ${n}`); if (!ok) fallos++; }
console.log(`\n${res.length - fallos}/${res.length} pruebas OK`);
process.exit(fallos ? 1 : 0);
