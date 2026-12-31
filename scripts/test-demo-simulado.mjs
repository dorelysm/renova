import { PGlite } from "@electric-sql/pglite";
import { migrate, seed } from "./lib/db.mjs";

const w = (x) => "G" + x.padEnd(55, "A");
const ENV = {
  SEED_ADMIN_WALLET: w("ADMIN"), SEED_RS_WALLET: w("RS"), SEED_GRUPO_WALLET: w("GRUPO"),
  SEED_GRUPO2_WALLET: w("GRUPODOS"), SEED_DONADOR_WALLET: w("DONADOR"), SEED_DONADOR2_WALLET: w("DONADORDOS"),
};
const db = new PGlite();
const client = { async query(sql, p) { if (p && p.length) return db.query(sql, p); const r = await db.exec(sql); return r[r.length - 1] ?? { rows: [] }; } };
await migrate(client);
const q = async (sql, p) => (await db.query(sql, p)).rows;
const n = async (t) => (await q(`SELECT count(*)::int n FROM ${t}`))[0].n;
const eq = (a, b, m) => { if (String(a) !== String(b)) throw new Error(`${m}: esperado ${b}, obtenido ${a}`); };
const res = [];
const check = async (nombre, fn) => { try { await fn(); res.push([true, nombre]); } catch (e) { res.push([false, `${nombre} -> ${e.message}`]); } };
const correr = () => seed(client, { demo: true, simulado: true, env: ENV, warn: () => {} });

const r1 = await correr();
const TABLAS = ["usuario", "grupo", "campana", "imagen", "hito", "aporte", "atribucion", "evidencia", "certificado_donacion", "donacion_especie", "movimiento_custodia", "historial_estado", "donador"];

await check("1. se crean 5 campañas simuladas en estados variados", async () => {
  eq(r1.simulado.campanas.length, 5, "campañas");
  const e = await q("SELECT estado FROM campana c JOIN grupo g ON g.id=c.grupo_id WHERE g.nombre_organizacion LIKE '%(simulado)' ORDER BY estado");
  eq(e.map((x) => x.estado).join(","), "completada,en_ejecucion,publicada,rechazada,subida", "estados");
});
await check("2. todo hash/id on-chain simulado empieza por SIMULADO-", async () => {
  for (const [t, col] of [["aporte", "tx_hash"], ["campana", "escrow_id"], ["campana", "escrow_tx_hash"], ["hito", "release_tx_hash"], ["certificado_donacion", "tx_hash"]]) {
    eq((await q(`SELECT count(*)::int n FROM ${t} WHERE ${col} IS NOT NULL AND ${col} NOT LIKE 'SIMULADO-%'`))[0].n, 0, `${t}.${col}`);
  }
  eq((await q("SELECT count(*)::int n FROM sello WHERE tx_hash IS NOT NULL"))[0].n, 0, "sello sin tx");
});
await check("meta de cada campaña simulada es personas o unidades, no el presupuesto", async () => {
  const m = await q("SELECT c.meta FROM campana c JOIN grupo g ON g.id=c.grupo_id WHERE g.nombre_organizacion LIKE '%(simulado)' ORDER BY c.meta");
  eq(m.map((x) => Number(x.meta)).join(","), "12,25,40,60,150", "metas");
});
await check("3. aportes confirmados de campañas fondeadas = presupuesto/tasa (4000)", async () => {
  for (const t of ["Huerta comunitaria y compostaje en Soledad", "Biblioteca móvil de reciclaje"]) {
    const r = (await q("SELECT c.presupuesto, COALESCE(SUM(a.monto_usdc),0) s FROM campana c LEFT JOIN aporte a ON a.campana_id=c.id AND a.estado='confirmado' WHERE c.titulo=$1 GROUP BY c.id", [t]))[0];
    eq(Number(r.s), Number(r.presupuesto) / 4000, t);
  }
});
await check("4. atribución de cada hito liberado suma exactamente su monto en USDC", async () => {
  const hs = await q("SELECT h.id, h.monto, h.orden, (SELECT count(*) FROM hito x WHERE x.campana_id=h.campana_id)::int total FROM hito h WHERE h.estado='liberado'");
  eq(hs.length > 0, true, "hay hitos liberados");
  for (const h of hs) {
    const s = (await q("SELECT COALESCE(SUM(monto_atribuido),0) s FROM atribucion WHERE hito_id=$1", [h.id]))[0].s;
    eq(Number(s), Number(h.monto) / 4000, `hito ${h.id}`);
  }
});
await check("5. campaña completada tiene todos los hitos liberados; en_ejecucion tiene uno pendiente de evidencia", async () => {
  eq((await q("SELECT count(*)::int n FROM hito h JOIN campana c ON c.id=h.campana_id WHERE c.estado='completada' AND h.estado<>'liberado'"))[0].n, 0, "completada");
  eq((await q("SELECT count(*)::int n FROM evidencia WHERE estado='enviada'"))[0].n, 1, "evidencia por revisar");
  eq((await q("SELECT count(*)::int n FROM evidencia WHERE estado='aprobada' AND NOT cumple_privacidad"))[0].n, 0, "aprobadas con privacidad");
});
await check("6. en especie: tres donaciones con movimientos coherentes", async () => {
  eq(await n("donacion_especie"), 3, "donaciones");
  const m = await q("SELECT d.estado, count(m.id)::int k FROM donacion_especie d JOIN movimiento_custodia m ON m.donacion_id=d.id GROUP BY d.id, d.estado ORDER BY k");
  eq(m.map((x) => `${x.estado}:${x.k}`).join(","), "registrada:1,en_transito:3,entregada:4", "movimientos");
});
await check("7. donador verificado de la demo en vivo recibe un aporte simulado en la campaña publicada", async () => {
  const r = await q("SELECT a.monto_usdc FROM aporte a JOIN donador d ON d.id=a.donador_id JOIN usuario u ON u.id=d.usuario_id WHERE u.wallet=$1", [ENV.SEED_DONADOR_WALLET]);
  eq(r.length, 1, "aportes");
});
await check("8. no toca la campaña de la demo en vivo (Ritmo y Reciclaje sigue en_revision, sin aportes)", async () => {
  const c = (await q("SELECT estado, escrow_id FROM campana WHERE titulo LIKE 'Tambores%'"))[0];
  eq(c.estado, "en_revision", "estado"); eq(c.escrow_id, null, "escrow");
});
await check("9. idempotente: segundo y tercer seed no cambian ningún conteo", async () => {
  const antes = Object.fromEntries(await Promise.all(TABLAS.map(async (t) => [t, await n(t)])));
  const r = await correr(); await correr();
  const despues = Object.fromEntries(await Promise.all(TABLAS.map(async (t) => [t, await n(t)])));
  for (const t of TABLAS) eq(despues[t], antes[t], t);
  eq(r.simulado.campanas.length, 0, "nada nuevo");
});
await check("10. sin SEED_DEMO_SIMULADO no se crea nada simulado", async () => {
  const d2 = new PGlite();
  const c2 = { async query(sql, p) { if (p && p.length) return d2.query(sql, p); const r = await d2.exec(sql); return r[r.length - 1] ?? { rows: [] }; } };
  await migrate(c2);
  await seed(c2, { demo: true, env: ENV, warn: () => {} });
  eq((await d2.query("SELECT count(*)::int n FROM aporte")).rows[0].n, 0, "aportes");
  eq((await d2.query("SELECT count(*)::int n FROM grupo WHERE nombre_organizacion LIKE '%(simulado)'")).rows[0].n, 0, "grupo");
});

await check("portadas de demo: cada campaña simulada tiene su foto y es idempotente (#81)", async () => {
  const sin = await q("SELECT titulo FROM campana c JOIN grupo g ON g.id=c.grupo_id WHERE g.nombre_organizacion LIKE '%(simulado)' AND c.portada_id IS NULL");
  eq(sin.length, 0, `campañas simuladas sin portada: ${sin.map((x) => x.titulo).join(", ")}`);
  const im = await q("SELECT mime, bytes, consentimiento FROM imagen");
  if (im.length < 5 || im.some((x) => x.mime !== "image/jpeg" || x.bytes > 1572864 || !x.consentimiento)) throw new Error("imágenes inválidas");
  const antes = await n("imagen");
  await correr();
  eq(await n("imagen"), antes, "imágenes tras repetir el seed");
});
await check("portadas de demo: no pisan una portada que el grupo ya subió", async () => {
  const c = (await q("SELECT id FROM campana WHERE titulo LIKE 'Huerta comunitaria%'"))[0].id;
  const u = (await q("SELECT g.usuario_id FROM campana c JOIN grupo g ON g.id=c.grupo_id WHERE c.id=$1", [c]))[0].usuario_id;
  const propia = (await q("INSERT INTO imagen (datos, mime, sha256, bytes, subida_por, consentimiento) VALUES ('\\x00','image/png','x',1,$1,true) RETURNING id", [u]))[0].id;
  await q("UPDATE campana SET portada_id=$2 WHERE id=$1", [c, propia]);
  await correr();
  eq((await q("SELECT portada_id FROM campana WHERE id=$1", [c]))[0].portada_id, propia, "portada propia");
});

let f = 0;
for (const [ok, nombre] of res) { console.log(`${ok ? "OK  " : "FAIL"} ${nombre}`); if (!ok) f++; }
console.log(`\n${res.length - f}/${res.length} pruebas pasaron`);
process.exit(f ? 1 : 0);
