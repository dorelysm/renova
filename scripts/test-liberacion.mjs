import { PGlite } from "@electric-sql/pglite";
import { migrate } from "./lib/db.mjs";
import {
  verificarCompletable, verificarAprobable, verificarLiberable, registrarPaso, registrarLiberacion,
  evidenciaParaEscrow, datosHitoEscrow, ACCION_COMPLETAR, ACCION_APROBAR,
} from "../src/lib/dominio/liberacion.ts";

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
const ug = await ins("INSERT INTO usuario (wallet, rol, nombre) VALUES ('GL1','grupo','G') RETURNING id", []);
const uo = await ins("INSERT INTO usuario (wallet, rol, nombre) VALUES ('GL2','grupo','Otro') RETURNING id", []);
const rs = await ins("INSERT INTO usuario (wallet, rol, nombre) VALUES ('GL3','admin','RS') RETURNING id", []);
const g = await ins("INSERT INTO grupo (usuario_id, nombre_organizacion, estado_habilitacion) VALUES ($1,'O','habilitado') RETURNING id", [ug.id]);
const camp = (estado, escrow) => ins("INSERT INTO campana (grupo_id, titulo, meta, presupuesto, estado, escrow_id) VALUES ($1,'C',1,1000,$2,$3) RETURNING id", [g.id, estado, escrow]);
const cEj = await camp("en_ejecucion", "CESC1");
const cFin = await camp("publicada", "CESC2");
const hito = (c, o, estado = "aprobado") => ins("INSERT INTO hito (campana_id, orden, descripcion, monto, estado) VALUES ($1,$2,'h',500,$3) RETURNING id", [c, o, estado]);
const h1 = await hito(cEj.id, 1);
const h2 = await hito(cEj.id, 2);
const hF = await hito(cFin.id, 1);
const hEv = await hito(cEj.id, 3, "evidencia_enviada");
const cEj2 = await camp("en_ejecucion", "CESC3");
const hP = await hito(cEj2.id, 1, "pendiente");
await pg.query("INSERT INTO evidencia (hito_id, archivo_key, sha256, descripcion, cumple_privacidad) VALUES ($1,'k','abc123','Taller realizado',true)", [hEv.id]);
const row = async (sql, p) => (await pg.query(sql, p)).rows[0];

const res = [];
async function check(n, fn) { try { await fn(); res.push([true, n]); } catch (e) { res.push([false, `${n} -> ${e.message}`]); } }
async function rechaza(n, fn, re) {
  await check(n, async () => {
    try { await fn(); } catch (e) { if (re && !re.test(e.message)) throw new Error(`mensaje inesperado: ${e.message}`); return; }
    throw new Error("debía fallar");
  });
}

await check("índice base 0 por orden", async () => {
  if ((await datosHitoEscrow(client, h1.id)).indice !== 0) throw new Error("h1");
  if ((await datosHitoEscrow(client, h2.id)).indice !== 1) throw new Error("h2");
});
await check("evidencia para escrow: hash + descripción", async () => {
  const t = await evidenciaParaEscrow(client, hEv.id);
  if (t !== "sha256:abc123") throw new Error(t);
});
await rechaza("completar: otro grupo no puede", () => verificarCompletable(client, hEv.id, uo.id), /no encontrado/);
await rechaza("completar: exige evidencia enviada", () => verificarCompletable(client, hP.id, ug.id), /evidencia enviada/);
await check("completar: también con el hito ya aprobado por RS (#105)", () => verificarCompletable(client, h1.id, ug.id));
await check("completar: grupo dueño en en_ejecucion", () => verificarCompletable(client, hEv.id, ug.id));
await rechaza("no se libera sin campaña en_ejecucion", () => verificarLiberable(client, hF.id), /totalmente fondeada/);
await rechaza("no se libera sin que el grupo complete", () => verificarAprobable(client, h1.id), /aún no marcó/);
await rechaza("no se libera sin aprobar en escrow", async () => {
  await registrarPaso(client, h1.id, ACCION_COMPLETAR, "TXC1", ug.id);
  await verificarLiberable(client, h1.id);
}, /aprobación del hito/);
await check("registrarPaso idempotente", async () => {
  if ((await registrarPaso(client, h1.id, ACCION_COMPLETAR, "TXC1b", ug.id)) !== false) throw new Error("duplicó");
  const n = (await row("SELECT count(*)::int n FROM auditoria WHERE entidad_id=$1 AND accion LIKE 'completar_hito:%'", [h1.id])).n;
  if (n !== 1) throw new Error(`n=${n}`);
});
await check("liberable tras completar y aprobar", async () => {
  await registrarPaso(client, h1.id, ACCION_APROBAR, "TXA1", rs.id);
  await verificarLiberable(client, h1.id);
});
await rechaza("registrarLiberacion exige aprobado", () => registrarLiberacion(client, hEv.id, "TXR0", rs.id), /hito aprobado/);
await rechaza("registrarLiberacion exige en_ejecucion", () => registrarLiberacion(client, hF.id, "TXRF", rs.id), /totalmente fondeada/);
await check("liberar h1: hito liberado con hash, campaña sigue en_ejecucion", async () => {
  const r = await registrarLiberacion(client, h1.id, "TXR1", rs.id);
  if (r.yaLiberado || r.campanaCompletada) throw new Error(JSON.stringify(r));
  const h = await row("SELECT estado, release_tx_hash, liberado_en FROM hito WHERE id=$1", [h1.id]);
  if (h.estado !== "liberado" || h.release_tx_hash !== "TXR1" || !h.liberado_en) throw new Error("hito");
  if ((await row("SELECT estado FROM campana WHERE id=$1", [cEj.id])).estado !== "en_ejecucion") throw new Error("campaña");
});
await check("registrarLiberacion idempotente", async () => {
  const r = await registrarLiberacion(client, h1.id, "OTRO", rs.id);
  if (!r.yaLiberado) throw new Error("no idempotente");
  if ((await row("SELECT release_tx_hash FROM hito WHERE id=$1", [h1.id])).release_tx_hash !== "TXR1") throw new Error("hash cambió");
  if ((await row("SELECT count(*)::int n FROM auditoria WHERE entidad_id=$1 AND accion LIKE 'liberar_hito:%'", [h1.id])).n !== 1) throw new Error("auditoría duplicada");
});
await check("campaña completa solo tras el último hito", async () => {
  await pg.query("UPDATE hito SET estado='aprobado' WHERE id IN ($1,$2)", [h2.id, hEv.id]);
  const a = await registrarLiberacion(client, h2.id, "TXR2", rs.id);
  if (a.campanaCompletada) throw new Error("completó antes de tiempo");
  const b = await registrarLiberacion(client, hEv.id, "TXR3", rs.id);
  if (!b.campanaCompletada) throw new Error("no completó");
  if ((await row("SELECT estado FROM campana WHERE id=$1", [cEj.id])).estado !== "completada") throw new Error("estado");
  const hist = await row("SELECT estado_anterior, estado_nuevo FROM historial_estado WHERE campana_id=$1", [cEj.id]);
  if (hist.estado_anterior !== "en_ejecucion" || hist.estado_nuevo !== "completada") throw new Error("historial");
});

// --- Atribución congelada al liberar (RF-30) ---
const ud1 = await ins("INSERT INTO usuario (wallet, rol, nombre) VALUES ('GLD1','donador','D1') RETURNING id", []);
const dn1 = await ins("INSERT INTO donador (usuario_id, nombre_o_razon_social, estado_verificacion) VALUES ($1,'D1','verificado') RETURNING id", [ud1.id]);
const dn2 = await ins("INSERT INTO donador (usuario_id, nombre_o_razon_social, estado_verificacion) VALUES ((SELECT id FROM usuario WHERE wallet='GL2'),'D2','verificado') RETURNING id", []);
// Tasa 3, hitos de 500 COP y presupuesto 1500: 166.6666667 + 166.6666667 + 166.6666666 (el último absorbe la diferencia) = 500 USDC.
const cAt = await ins("INSERT INTO campana (grupo_id, titulo, meta, presupuesto, estado, escrow_id, tasa_cop_usdc) VALUES ($1,'CA',1,1500,'en_ejecucion','CESC3',3) RETURNING id", [g.id]);
const ha = [];
for (const o of [1, 2, 3]) ha.push((await hito(cAt.id, o)).id);
const ap = async (d, m, h) => pg.query("INSERT INTO aporte (campana_id, donador_id, monto_usdc, tx_hash, estado) VALUES ($1,$2,$3,$4,'confirmado')", [cAt.id, d, m, h]);
await ap(dn1.id, "500.1234567", "AT1"); await ap(dn2.id, "299.8765433", "AT2"); await ap(dn1.id, "200", "AT3");
const filas = async (h) => (await pg.query("SELECT a.tx_hash, x.monto_atribuido::text m FROM atribucion x JOIN aporte a ON a.id = x.aporte_id WHERE x.hito_id=$1 ORDER BY a.tx_hash", [h])).rows;
const suma = async (h) => (await row("SELECT COALESCE(SUM(monto_atribuido),0)::text s FROM atribucion WHERE hito_id=$1", [h])).s;
const aprobar = (h) => pg.query("UPDATE hito SET estado='aprobado' WHERE id=$1", [h]);

await check("atribución: filas por aporte que suman EXACTAMENTE el monto del hito", async () => {
  await aprobar(ha[0]);
  await registrarLiberacion(client, ha[0], "TXA_1", rs.id);
  const f = await filas(ha[0]);
  if (f.length !== 3) throw new Error(`filas ${f.length}`);
  if (Number(await suma(ha[0])) !== 166.6666667) throw new Error(`suma ${await suma(ha[0])}`);
  // el resto de redondeo va al aporte más grande (AT1)
  const m = Object.fromEntries(f.map((x) => [x.tx_hash, x.m]));
  if (Number(m.AT1) <= 83 || Number(m.AT1) >= 84) throw new Error(JSON.stringify(m));
});
await check("atribución: es idempotente (reintento no duplica ni cambia)", async () => {
  const antes = JSON.stringify(await filas(ha[0]));
  await registrarLiberacion(client, ha[0], "TXA_1", rs.id);
  if (JSON.stringify(await filas(ha[0])) !== antes) throw new Error("cambió");
});
await check("atribución: un aporte posterior no cambia lo ya congelado", async () => {
  const antes = JSON.stringify(await filas(ha[0]));
  await ap(dn2.id, "5000", "AT4");
  await aprobar(ha[1]);
  await registrarLiberacion(client, ha[1], "TXA_2", rs.id);
  if (JSON.stringify(await filas(ha[0])) !== antes) throw new Error("el hito 1 cambió");
  if (Number(await suma(ha[1])) !== 166.6666667) throw new Error(`suma h2 ${await suma(ha[1])}`);
  if ((await filas(ha[1])).length !== 4) throw new Error("h2 debe repartir entre los 4 aportes confirmados al liberar");
});
await check("atribución: el último hito suma lo restante del presupuesto (166.6666666)", async () => {
  await aprobar(ha[2]);
  await registrarLiberacion(client, ha[2], "TXA_3", rs.id);
  if (Number(await suma(ha[2])) !== 166.6666666) throw new Error(`suma h3 ${await suma(ha[2])}`);
});
await check("atribución: campaña sin tasa no escribe filas", async () => {
  if ((await row("SELECT count(*)::int n FROM atribucion WHERE hito_id=$1", [h2.id])).n !== 0) throw new Error("h2 de campaña sin tasa tiene filas");
});

let fallos = 0;
for (const [ok, n] of res) { console.log(`${ok ? "OK  " : "FAIL"} ${n}`); if (!ok) fallos++; }
console.log(`\n${res.length - fallos}/${res.length} pruebas OK`);
process.exit(fallos ? 1 : 0);
