import { PGlite } from "@electric-sql/pglite";
import { migrate, seed } from "./lib/db.mjs";
import { aUsdc, atribuirHito, proyectosDelDonador, detalleDelDonador, aportesEnProceso } from "../src/lib/dominio/aportes.ts";
import { usdcACop, textoCop } from "../src/lib/cop.ts";
import { copConUsdc, usdcConCop } from "../src/lib/formato.ts";
import { metaUsdc } from "../src/lib/dominio/donaciones.ts";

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
async function check(nombre, fn) {
  try {
    await fn();
    resultados.push([true, nombre]);
  } catch (e) {
    resultados.push([false, `${nombre} -> ${e.message}`]);
  }
}
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: esperado ${b}, obtenido ${a}`); };
const cerca = (a, b, m) => { if (Math.abs(a - b) > 1e-9) throw new Error(`${m}: esperado ${b}, obtenido ${a}`); };

await migrate(client);
await seed(client, { demo: true, env: ENV, warn: () => {} });
const grupo = (await db.query("SELECT id FROM grupo LIMIT 1")).rows[0].id;

let n = 0;
async function donador(nombre) {
  n++;
  const u = (await db.query(
    "INSERT INTO usuario (rol, wallet, nombre) VALUES ('donador', $1, $2) RETURNING id", [`GDON${n}`.padEnd(56, "A"), nombre],
  )).rows[0].id;
  const d = (await db.query(
    "INSERT INTO donador (usuario_id, nombre_o_razon_social, estado_verificacion) VALUES ($1, $2, 'verificado') RETURNING id", [u, nombre],
  )).rows[0].id;
  return { u, d };
}
async function campana(titulo, tasa) {
  const id = (await db.query(
    "INSERT INTO campana (grupo_id, titulo, descripcion, meta, presupuesto, estado, tasa_cop_usdc) VALUES ($1, $2, 'desc', 1000000, 1000000, 'publicada', $3) RETURNING id",
    [grupo, titulo, tasa],
  )).rows[0].id;
  const hitos = [];
  const def = [[1, 500000, "liberado"], [2, 250000, "pendiente"], [3, 250000, "pendiente"]];
  for (const [orden, monto, est] of def) {
    hitos.push((await db.query(
      "INSERT INTO hito (campana_id, orden, descripcion, monto, estado) VALUES ($1, $2, $3, $4, $5) RETURNING id",
      [id, orden, `Hito ${orden}`, monto, est],
    )).rows[0].id);
  }
  return { id, hitos };
}
let tx = 0;
async function aporte(c, d, monto, estado = "confirmado") {
  tx++;
  return (await db.query(
    "INSERT INTO aporte (campana_id, donador_id, monto_usdc, tx_hash, estado) VALUES ($1, $2, $3, $4, $5) RETURNING id",
    [c, d, monto, `tx${tx}`, estado],
  )).rows[0].id;
}

const A = await donador("Donante A");
const B = await donador("Donante B");
const C1 = await campana("Campaña con tasa", 4000);
const aporteA = await aporte(C1.id, A.d, 100);
await aporte(C1.id, B.d, 150);

await check("aUsdc convierte y devuelve null sin tasa válida", async () => {
  eq(aUsdc(1000000, 4000), 250, "1.000.000/4000");
  eq(aUsdc(1000, null), null, "null");
  eq(aUsdc(1000, undefined), null, "undefined");
  eq(aUsdc(1000, 0), null, "0");
  eq(aUsdc(1000, -5), null, "negativa");
});
await check("atribuirHito proporcional y 0 con total 0", async () => {
  cerca(atribuirHito(125, 100, 250), 50, "proporcional");
  eq(atribuirHito(125, 100, 0), 0, "total 0");
});
await check("detalle de A: meta 250 USDC, hito 1 atribuido 50, otros 0", async () => {
  const d = await detalleDelDonador(client, A.u, C1.id);
  eq(d.moneda, "USDC", "moneda");
  cerca(d.meta, 250, "meta");
  eq(d.hitos.length, 3, "hitos");
  cerca(d.hitos[0].monto, 125, "monto hito1");
  cerca(d.hitos[0].atribuido, 50, "atribuido hito1");
  eq(d.hitos[1].atribuido, 0, "hito2");
  eq(d.hitos[2].atribuido, 0, "hito3");
  eq(d.aportes.length, 1, "aportes propios");
  eq(d.aportes[0].monto, 100, "monto aporte");
});
await check("aislamiento: A no ve campaña donde solo aportó B", async () => {
  const C2 = await campana("Solo B", 4000);
  await aporte(C2.id, B.d, 80);
  eq(await detalleDelDonador(client, A.u, C2.id), null, "detalle");
  const ps = await proyectosDelDonador(client, A.u);
  eq(ps.some((p) => p.id === C2.id), false, "excluida del listado");
  eq(ps.length, 1, "solo su proyecto");
  eq(ps[0].aportado, 100, "aportado A");
  cerca(ps[0].meta, 250, "meta listado");
  eq(ps[0].moneda, "USDC", "moneda listado");
});
await check("aportes pendiente/fallido se ignoran", async () => {
  const D = await donador("Donante D");
  const C3 = await campana("Pendientes", 4000);
  await aporte(C3.id, D.d, 40, "pendiente");
  await aporte(C3.id, D.d, 60, "fallido");
  eq(await detalleDelDonador(client, D.u, C3.id), null, "detalle");
  eq((await proyectosDelDonador(client, D.u)).length, 0, "listado");
  // tampoco cuentan en el total de la campaña
  await aporte(C3.id, A.d, 100);
  const d = await detalleDelDonador(client, A.u, C3.id);
  cerca(d.hitos[0].atribuido, 100, "A es el único confirmado (tope = su aporte)");
});
await check("filas de atribucion sobrescriben el valor proporcional", async () => {
  await db.query("INSERT INTO atribucion (aporte_id, hito_id, monto_atribuido) VALUES ($1, $2, 33)", [aporteA, C1.hitos[0]]);
  const d = await detalleDelDonador(client, A.u, C1.id);
  cerca(d.hitos[0].atribuido, 33, "atribuido registrado");
  eq(d.hitos[1].atribuido, 0, "hito2 sigue en 0");
  await db.query("DELETE FROM atribucion");
});
await check("campaña sin tasa: moneda COP y sin etiquetar USDC", async () => {
  const D = await donador("Donante E");
  const C4 = await campana("Sin tasa", null);
  await aporte(C4.id, D.d, 50);
  const d = await detalleDelDonador(client, D.u, C4.id);
  eq(d.moneda, "COP", "moneda");
  eq(d.meta, 1000000, "meta en COP");
  eq(d.hitos[0].monto, 500000, "monto hito en COP");
  eq(d.hitos[0].atribuido, 0, "sin tasa no hay atribución proporcional");
  const p = (await proyectosDelDonador(client, D.u))[0];
  eq(p.moneda, "COP", "moneda listado");
  eq(p.meta, 1000000, "meta listado");
  eq(p.aportado, 50, "aportado sigue en USDC");
});
await check("solo evidencias aprobadas y con privacidad; sin archivo_key", async () => {
  const h = C1.hitos[0];
  const ins = (desc, est, priv) => db.query(
    "INSERT INTO evidencia (hito_id, archivo_key, descripcion, estado, cumple_privacidad) VALUES ($1, 'secreto/key.jpg', $2, $3, $4)", [h, desc, est, priv],
  );
  await ins("ok", "aprobada", true);
  await ins("sin privacidad", "aprobada", false);
  await ins("enviada", "enviada", true);
  await ins("rechazada", "rechazada", true);
  const d = await detalleDelDonador(client, A.u, C1.id);
  eq(d.hitos[0].evidencias.length, 1, "evidencias visibles");
  eq(d.hitos[0].evidencias[0].descripcion, "ok", "descripcion");
  eq(d.hitos[1].evidencias.length, 0, "hito2 sin evidencias");
  const json = JSON.stringify(d);
  eq(json.includes("archivo_key"), false, "campo archivo_key");
  eq(json.includes("secreto/key.jpg"), false, "valor de la key");
});

await check("atribuirHito con tope en el aporte del donador", async () => {
  eq(atribuirHito(150, 100, 100), 100, "tope");
});
await check("respaldo por hito: con filas se usan; un liberado sin filas usa la proporción", async () => {
  const D = await donador("Donante F");
  const C5 = await campana("Mezcla", 4000);
  await db.query("UPDATE hito SET estado='liberado' WHERE id=$1", [C5.hitos[1]]);
  const ap = await aporte(C5.id, D.d, 100);
  await db.query("INSERT INTO atribucion (aporte_id, hito_id, monto_atribuido) VALUES ($1, $2, 70)", [ap, C5.hitos[0]]);
  const d = await detalleDelDonador(client, D.u, C5.id);
  cerca(d.hitos[0].atribuido, 70, "hito1 usa la fila");
  cerca(d.hitos[1].atribuido, 62.5, "hito2 sin fila = proporcional (250000/4000 x 100/100)");
});
await check("dos aportes confirmados en una campaña se suman", async () => {
  const D = await donador("Donante G");
  const C6 = await campana("Dos aportes", 4000);
  await aporte(C6.id, D.d, 30);
  await aporte(C6.id, D.d, 20);
  const ps = await proyectosDelDonador(client, D.u);
  eq(ps.length, 1, "un proyecto");
  eq(ps[0].aportado, 50, "aportado");
  eq((await detalleDelDonador(client, D.u, C6.id)).aportes.length, 2, "aportes");
});

await check("usdcACop/textoCop: equivalente con tasa y nada sin tasa válida", async () => {
  eq(usdcACop(25, 4000), 100000, "25 USDC a 4000");
  eq(usdcACop(25, null), null, "null");
  eq(usdcACop(25, 0), null, "0");
  eq(textoCop(25, 4000), "≈ 100.000 COP", "texto");
  eq(textoCop(0.5, 4123.4567), "≈ 2.062 COP", "redondeo");
  eq(textoCop(25, undefined), null, "sin tasa");
});
await check("tasa expuesta en listado y detalle solo si la campaña la tiene", async () => {
  const D = await donador("Donante F");
  const Ct = await campana("Con tasa F", 4000);
  const Cs = await campana("Sin tasa F", null);
  await aporte(Ct.id, D.d, 25);
  await aporte(Cs.id, D.d, 25);
  const ps = await proyectosDelDonador(client, D.u);
  eq(ps.find((p) => p.id === Ct.id).tasa, 4000, "listado con tasa");
  eq(ps.find((p) => p.id === Cs.id).tasa, null, "listado sin tasa");
  eq((await detalleDelDonador(client, D.u, Ct.id)).tasa, 4000, "detalle con tasa");
  eq((await detalleDelDonador(client, D.u, Cs.id)).tasa, null, "detalle sin tasa");
});

await check("aportesEnProceso: pendientes y fallidos recientes, solo los propios", async () => {
  const D = await donador("Donante G");
  const E = await donador("Donante H");
  const C = await campana("Con estados", 4000);
  await aporte(C.id, D.d, 10, "confirmado");
  await aporte(C.id, D.d, 20, "pendiente");
  await aporte(C.id, D.d, 30, "fallido");
  await aporte(C.id, E.d, 40, "pendiente");
  const viejo = await aporte(C.id, D.d, 50, "fallido");
  await db.query("UPDATE aporte SET fecha = now() - interval '10 days' WHERE id = $1", [viejo]);
  const r = await aportesEnProceso(client, D.u);
  eq(r.length, 2, "un pendiente y un fallido reciente (sin confirmados, sin ajenos, sin fallidos viejos)");
  eq(r.filter((x) => x.estado === "pendiente").length, 1, "pendiente");
  eq(r.filter((x) => x.estado === "fallido")[0].monto, 30, "fallido");
  eq(r.every((x) => x.campana === "Con estados"), true, "campaña");
  eq((await aportesEnProceso(client, E.u)).length, 1, "H solo ve el suyo");
});

await check("monto a recaudar: suma de hitos (no meta ni presupuesto), igual que metaUsdc; sin tasa en COP", async () => {
  const D = await donador("Donante I");
  for (const tasa of [3000, null]) {
    const c = await campana(`Hitos ${tasa}`, tasa);
    await db.query("UPDATE campana SET meta = 30, presupuesto = 900000 WHERE id = $1", [c.id]);
    await aporte(c.id, D.d, 10);
    const esperado = tasa ? await metaUsdc(client, c.id) : 1000000;
    cerca((await detalleDelDonador(client, D.u, c.id)).meta, esperado, `detalle ${tasa}`);
    cerca((await proyectosDelDonador(client, D.u)).find((p) => p.id === c.id).meta, esperado, `listado ${tasa}`);
  }
});
await check("monto a recaudar: sin hitos usa el presupuesto, con y sin tasa", async () => {
  const D = await donador("Donante J");
  for (const [tasa, esperado] of [[4000, 225], [null, 900000]]) {
    const c = await campana(`Sin hitos ${tasa}`, tasa);
    await db.query("DELETE FROM hito WHERE campana_id = $1", [c.id]);
    await db.query("UPDATE campana SET meta = 30, presupuesto = 900000 WHERE id = $1", [c.id]);
    await aporte(c.id, D.d, 10);
    cerca((await detalleDelDonador(client, D.u, c.id)).meta, esperado, `detalle ${tasa}`);
    cerca((await proyectosDelDonador(client, D.u)).find((p) => p.id === c.id).meta, esperado, `listado ${tasa}`);
  }
});
await check("copConUsdc/usdcConCop: dos monedas con tasa, una sola sin tasa válida", async () => {
  eq(copConUsdc(1000000, 4000), "1.000.000 COP (≈ 250 USDC)", "COP con tasa");
  eq(copConUsdc("1000000", "4000"), "1.000.000 COP (≈ 250 USDC)", "textos de la BD");
  eq(usdcConCop(250, 4000), "250 USDC (≈ 1.000.000 COP)", "USDC con tasa");
  for (const t of [null, undefined, 0, -1, "x"]) {
    eq(copConUsdc(1000000, t), "1.000.000 COP", `COP tasa ${t}`);
    eq(usdcConCop(250, t), "250 USDC", `USDC tasa ${t}`);
  }
});

let fallos = 0;
for (const [ok, msg] of resultados) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${msg}`);
  if (!ok) fallos++;
}
console.log(`\n${resultados.length - fallos}/${resultados.length} pruebas OK`);
await db.close();
process.exit(fallos ? 1 : 0);
