// "Qué sigue" en los paneles (#84, Fase 3): próximo paso de cada rol.
import { PGlite } from "@electric-sql/pglite";
import { migrate, seed } from "./lib/db.mjs";
import { pasosDeGrupo, pasosDeBandeja, pasosDeDonador } from "../src/lib/dominio/siguiente.ts";

const db = new PGlite();
const client = {
  async query(sql, params) {
    if (params && params.length) return db.query(sql, params);
    const res = await db.exec(sql);
    return res[res.length - 1] ?? { rows: [] };
  },
};
const ENV = {
  SEED_ADMIN_WALLET: "GTESTADMINAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  SEED_RS_WALLET: "GTESTRSAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  SEED_GRUPO_WALLET: "GTESTGRUPOAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
};
const resultados = [];
async function check(n, fn) { try { await fn(); resultados.push([true, n]); } catch (e) { resultados.push([false, `${n} -> ${e.message}`]); } }
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: esperado ${b}, obtenido ${a}`); };

await migrate(client);
await seed(client, { demo: true, env: ENV, warn: () => {} });
const g = (await db.query("SELECT id, usuario_id FROM grupo LIMIT 1")).rows[0];
const estado = (e) => db.query("UPDATE grupo SET estado_habilitacion = $2 WHERE id = $1", [g.id, e]);
const textos = async () => (await pasosDeGrupo(client, g.usuario_id)).map((p) => p.texto).join(" | ");
const crear = async (titulo, est) => (await db.query(
  `INSERT INTO campana (grupo_id, titulo, descripcion, estado, meta, presupuesto) VALUES ($1, $2, 'd', $3, 10, 1000000) RETURNING id`, [g.id, titulo, est])).rows[0].id;
const incluye = (t, x, m) => { if (!t.includes(x)) throw new Error(`${m}: no aparece "${x}" en "${t}"`); };

await check("usuario sin grupo no tiene pasos", async () => {
  eq((await pasosDeGrupo(client, "00000000-0000-4000-8000-000000000000")).length, 0, "pasos");
});
await check("en formación: un solo paso hacia el progreso", async () => {
  await estado("en_formacion");
  const p = await pasosDeGrupo(client, g.usuario_id);
  eq(p.length, 1, "pasos"); eq(p[0].href, "/grupo/progreso", "href"); incluye(p[0].texto, "cursos", "texto");
});
await check("listo: espera a RS", async () => {
  await estado("listo");
  incluye(await textos(), "RS revisará", "listo");
});
await check("revocado: lleva al sello", async () => {
  await estado("revocado");
  const p = await pasosDeGrupo(client, g.usuario_id);
  eq(p[0].href, "/grupo/sello", "href");
});
await check("habilitado: borrador, rechazada y evidencia pendiente generan pasos con su enlace", async () => {
  await estado("habilitado");
  const b = await crear("Mi borrador", "borrador");
  const r = await crear("Mi rechazada", "rechazada");
  const e = await crear("Mi ejecucion", "en_ejecucion");
  await db.query("INSERT INTO hito (campana_id, orden, descripcion, monto, estado) VALUES ($1,1,'h',1000000,'pendiente')", [e]);
  const p = await pasosDeGrupo(client, g.usuario_id);
  const por = (t) => p.find((x) => x.texto.includes(t));
  eq(por("Mi borrador").href, `/grupo/campanas/${b}`, "borrador");
  eq(por("Mi rechazada").href, `/grupo/campanas/${r}`, "rechazada");
  eq(por("Mi ejecucion").href, `/grupo/campanas/${e}/evidencias`, "evidencia");
});
await check("campaña en ejecución: un paso por lo que espera al grupo (#106)", async () => {
  const e = await crear("Ejec2", "en_ejecucion");
  const hh = (o, est) => db.query("INSERT INTO hito (campana_id, orden, descripcion, monto, estado) VALUES ($1,$2,'h',1000,$3) RETURNING id", [e, o, est]).then((r) => r.rows[0].id);
  const hAp = await hh(1, "aprobado");
  await hh(2, "evidencia_enviada");
  const hRe = await hh(3, "pendiente");
  const hRev = await hh(4, "evidencia_enviada");
  await db.query("INSERT INTO evidencia (hito_id, archivo_key, estado, motivo_rechazo, cumple_privacidad) VALUES ($1,'k','rechazada','borrosa',true)", [hRe]);
  await db.query("INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id) VALUES ($1,'completar_hito:T','hito',$2)", [g.usuario_id, hRev]);
  const t = (await pasosDeGrupo(client, g.usuario_id)).filter((p) => p.texto.includes("Ejec2")).map((p) => p.texto);
  eq(t.filter((x) => x.includes("como completado")).length, 2, "dos hitos por firmar (aprobado y enviado sin firma)");
  eq(t.filter((x) => x.includes("rechazó")).length, 1, "un rechazo");
  eq(t.filter((x) => x.includes("está revisando")).length, 1, "uno en revisión");
  void hAp;
});
await check("sin sello pide activarlo", async () => {
  await db.query("DELETE FROM sello WHERE grupo_id = $1", [g.id]);
  incluye(await textos(), "Activa tu Sello", "sello");
});
await check("bandeja de RS: solo cantidades mayores que 0", async () => {
  const p = pasosDeBandeja([{ titulo: "A", cantidad: 0, href: "/a" }, { titulo: "B", cantidad: 3, href: "/b" }]);
  eq(p.length, 1, "pasos"); eq(p[0].href, "/b", "href"); incluye(p[0].texto, "3", "cantidad");
});
await check("donador sin aportes: invita a elegir una campaña", async () => {
  const p = pasosDeDonador(0, []);
  eq(p.length, 1, "pasos"); eq(p[0].href, "/campanas", "href");
});
await check("donador con aporte pendiente: nada que hacer, solo esperar", async () => {
  eq(pasosDeDonador(0, [{ estado: "pendiente", campana: "X", campanaId: "c1" }]).length, 0, "pasos");
});
await check("donador con aporte fallido: enlace para donar de nuevo", async () => {
  const p = pasosDeDonador(2, [{ estado: "fallido", campana: "X", campanaId: "c1" }]);
  eq(p.length, 1, "pasos"); eq(p[0].href, "/donador/donar/c1", "href"); incluye(p[0].texto, "«X»", "texto");
});
await check("donador con aportes confirmados: todo al día", async () => {
  eq(pasosDeDonador(3, []).length, 0, "pasos");
});

for (const [ok, n] of resultados) console.log(`${ok ? "OK  " : "FALLA"} ${n}`);
const fallas = resultados.filter(([ok]) => !ok).length;
console.log(`\n${resultados.length - fallas}/${resultados.length} pruebas pasaron`);
process.exit(fallas ? 1 : 0);
