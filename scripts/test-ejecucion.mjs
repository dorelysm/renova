// Avance de hitos en ejecución (#104, #106, #107): etapas, resumen y textos.
import { PGlite } from "@electric-sql/pglite";
import { migrate } from "./lib/db.mjs";
import { etapaDeHito, avanceDeCampana, resumenAvance, textoParaGrupo, textoParaRs } from "../src/lib/dominio/ejecucion.ts";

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
const res = [];
async function check(n, fn) { try { await fn(); res.push([true, n]); } catch (e) { res.push([false, `${n} -> ${e.message}`]); } }
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: esperado ${b}, obtenido ${a}`); };

await check("etapa y turno según estado y firma del grupo", () => {
  const e = (s, c) => { const r = etapaDeHito(s, c); return `${r.etapa}${r.turno ?? "-"}`; };
  eq(e("pendiente", false), "1grupo", "pendiente");
  eq(e("evidencia_enviada", false), "2grupo", "enviada sin firma");
  eq(e("evidencia_enviada", true), "3rs", "enviada firmada");
  eq(e("aprobado", false), "2grupo", "aprobado sin firma (RS aprobó antes)");
  eq(e("aprobado", true), "4rs", "aprobado firmado");
  eq(e("liberado", true), "5-", "liberado");
});

const u = await ins("INSERT INTO usuario (wallet, rol, nombre) VALUES ('GE1','grupo','G') RETURNING id", []);
const g = await ins("INSERT INTO grupo (usuario_id, nombre_organizacion, estado_habilitacion) VALUES ($1,'O','habilitado') RETURNING id", [u.id]);
const c = await ins("INSERT INTO campana (grupo_id, titulo, meta, presupuesto, estado, escrow_id) VALUES ($1,'C',1,5000,'en_ejecucion','E1') RETURNING id", [g.id]);
const hito = (o, estado, monto = 1000) => ins("INSERT INTO hito (campana_id, orden, descripcion, monto, estado) VALUES ($1,$2,'h',$3,$4) RETURNING id", [c.id, o, monto, estado]);
const h1 = await hito(1, "liberado");
await pg.query("UPDATE hito SET release_tx_hash='TXL' WHERE id=$1", [h1.id]);
const h2 = await hito(2, "aprobado");
const h3 = await hito(3, "evidencia_enviada");
const h4 = await hito(4, "pendiente");
const h5 = await hito(5, "pendiente");
const completar = (h) => pg.query("INSERT INTO auditoria (usuario_id, accion, entidad, entidad_id) VALUES ($1,$2,'hito',$3)", [u.id, "completar_hito:TX", h.id]);
await completar(h1); await completar(h3);
await pg.query("INSERT INTO evidencia (hito_id, archivo_key, estado, motivo_rechazo, cumple_privacidad) VALUES ($1,'k','rechazada','Foto borrosa',true)", [h4.id]);
await pg.query("INSERT INTO evidencia (hito_id, archivo_key, cumple_privacidad) VALUES ($1,'k2',true)", [h3.id]);

await check("avanceDeCampana: estado, firma, evidencias y rechazo de cada hito", async () => {
  const a = await avanceDeCampana(client, c.id);
  eq(a.length, 5, "hitos");
  eq(a[0].releaseTx, "TXL", "hash");
  eq(a[1].completado, false, "h2 sin firma"); eq(a[1].etapa, 2, "h2 etapa");
  eq(a[2].completado, true, "h3 firmado"); eq(a[2].etapa, 3, "h3 etapa"); eq(a[2].evidencias, 1, "h3 evidencias");
  eq(a[3].ultimoRechazo, "Foto borrosa", "h4 rechazo"); eq(a[3].evidencias, 0, "h4 evidencias (la rechazada no cuenta)");
  eq(a[4].ultimoRechazo, null, "h5 sin rechazo");
  eq(a[2].ultimoRechazo, null, "el rechazo solo se muestra mientras el hito está pendiente");
});
await check("resumenAvance: montos liberados y por liberar", async () => {
  const r = resumenAvance(await avanceDeCampana(client, c.id));
  eq(r.total, 5, "total"); eq(r.liberados, 1, "liberados"); eq(r.montoLiberado, 1000, "liberado"); eq(r.montoPorLiberar, 4000, "por liberar");
});
await check("textos para el grupo y para RS", async () => {
  const [a1, a2, a3, a4, a5] = await avanceDeCampana(client, c.id);
  const inc = (t, x) => { if (!t.includes(x)) throw new Error(`"${t}" no incluye "${x}"`); };
  inc(textoParaGrupo(a1), "ya están en tu wallet"); inc(textoParaGrupo(a2), "Firma en tu wallet");
  inc(textoParaGrupo(a3), "revisando"); inc(textoParaGrupo(a4), "rechazó"); inc(textoParaGrupo(a5), "Sube la evidencia");
  inc(textoParaRs(a2), "falta que el grupo"); inc(textoParaRs(a3), "por revisar"); inc(textoParaRs(a5), "Esperando");
});

for (const [ok, n] of res) console.log(`${ok ? "OK  " : "FALLA"} ${n}`);
const fallos = res.filter(([ok]) => !ok).length;
console.log(`\n${res.length - fallos}/${res.length} pruebas`);
process.exit(fallos ? 1 : 0);
