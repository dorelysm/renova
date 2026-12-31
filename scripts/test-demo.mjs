import { PGlite } from "@electric-sql/pglite";
import { migrate, seed } from "./lib/db.mjs";

async function nuevaDb() {
  const db = new PGlite();
  const client = {
    async query(sql, params) {
      if (params && params.length) return db.query(sql, params);
      const res = await db.exec(sql);
      return res[res.length - 1] ?? { rows: [] };
    },
  };
  await migrate(client);
  return { db, client };
}

const w = (x) => "G" + x.padEnd(55, "A");
const ENV = {
  SEED_ADMIN_WALLET: w("ADMIN"),
  SEED_RS_WALLET: w("RS"),
  SEED_GRUPO_WALLET: w("GRUPO"),
  SEED_GRUPO2_WALLET: w("GRUPODOS"),
  SEED_DONADOR_WALLET: w("DONADOR"),
  SEED_DONADOR2_WALLET: w("DONADORDOS"),
};
const TITULO = "Tambores y equipo de sonido para Ritmo y Reciclaje";

const resultados = [];
async function check(nombre, fn) {
  try {
    await fn();
    resultados.push([true, nombre]);
  } catch (e) {
    resultados.push([false, `${nombre} -> ${e.message}`]);
  }
}
const eq = (a, b, m) => {
  if (String(a) !== String(b)) throw new Error(`${m}: esperado ${b}, obtenido ${a}`);
};

const { db, client } = await nuevaDb();
await seed(client, { demo: true, env: ENV, warn: () => {} });
const q = async (sql, p) => (await db.query(sql, p)).rows;
const n = async (tabla) => (await q(`SELECT count(*)::int n FROM ${tabla}`))[0].n;
const TABLAS = ["usuario", "grupo", "progreso_curso", "sello", "campana", "hito", "entregable", "historial_estado", "donador"];
const conteos = async () => Object.fromEntries(await Promise.all(TABLAS.map(async (t) => [t, await n(t)])));
const grupo2 = async () => (await q("SELECT g.* FROM grupo g WHERE nombre_organizacion = 'Ritmo y Reciclaje'"))[0];
const campana = async () => (await q("SELECT * FROM campana WHERE titulo = $1", [TITULO]))[0];
const rsId = (await q("SELECT id FROM usuario WHERE wallet = $1", [ENV.SEED_RS_WALLET]))[0].id;

await check("1. grupo Ritmo y Reciclaje habilitado, 3/3 cursos, sello vigente sin tx", async () => {
  const g = await grupo2();
  eq(g.estado_habilitacion, "habilitado", "estado");
  const p = await q("SELECT count(*)::int n FROM progreso_curso WHERE grupo_id=$1 AND completado", [g.id]);
  eq(p[0].n, 3, "cursos completados");
  eq((await q("SELECT count(*)::int n FROM progreso_curso WHERE grupo_id=$1", [g.id]))[0].n, 3, "cursos totales");
  const s = await q("SELECT * FROM sello WHERE grupo_id=$1", [g.id]);
  eq(s.length, 1, "sellos");
  eq(s[0].estado, "vigente", "sello estado");
  eq(s[0].tx_hash, null, "tx_hash");
  eq(s[0].emisor, ENV.SEED_RS_WALLET, "emisor");
});

await check("2. Colectivo demo Atlántico sigue en_formacion con 2/3 cursos", async () => {
  const g = (await q("SELECT * FROM grupo WHERE nombre_organizacion = 'Colectivo demo Atlántico'"))[0];
  eq(g.estado_habilitacion, "en_formacion", "estado");
  eq((await q("SELECT count(*)::int n FROM progreso_curso WHERE grupo_id=$1 AND completado", [g.id]))[0].n, 2, "completados");
  eq((await q("SELECT count(*)::int n FROM sello WHERE grupo_id=$1", [g.id]))[0].n, 0, "sin sello");
});

await check("3. campaña en_revision con hitos, entregables e historial", async () => {
  eq((await q("SELECT count(*)::int n FROM campana WHERE titulo=$1", [TITULO]))[0].n, 1, "una campaña");
  const c = await campana();
  eq(c.estado, "en_revision", "estado");
  eq(Number(c.meta), 30, "meta (personas o unidades)");
  eq(Number(c.presupuesto), 1000000, "presupuesto");
  for (const k of ["escrow_id", "escrow_tx_hash", "publicada_en", "tasa_cop_usdc", "plazo_financiacion"]) eq(c[k], null, k);
  const h = await q("SELECT orden, monto, estado FROM hito WHERE campana_id=$1 ORDER BY orden", [c.id]);
  eq(h.map((x) => Number(x.monto)).join(","), "500000,250000,250000", "montos");
  eq(h.every((x) => x.estado === "pendiente"), true, "hitos pendientes");
  eq(h.reduce((a, x) => a + Number(x.monto), 0), Number(c.presupuesto), "suma = presupuesto");
  eq((await q("SELECT count(*)::int n FROM entregable WHERE campana_id=$1", [c.id]))[0].n, 2, "entregables");
  const hist = await q("SELECT estado_anterior a, estado_nuevo b FROM historial_estado WHERE campana_id=$1 ORDER BY fecha", [c.id]);
  eq(hist.map((x) => `${x.a}>${x.b}`).join(","), "null>borrador,borrador>subida,subida>en_revision", "historial");
});

await check("4. dos donadores: uno verificado por RS, uno pendiente, rol donador", async () => {
  eq(await n("donador"), 2, "donadores");
  const d = await q(
    `SELECT d.estado_verificacion e, d.verificado_por v, u.rol, u.wallet FROM donador d JOIN usuario u ON u.id = d.usuario_id`,
  );
  eq(d.every((x) => x.rol === "donador"), true, "rol");
  const ver = d.filter((x) => x.e === "verificado");
  const pen = d.filter((x) => x.e === "pendiente");
  eq(ver.length, 1, "verificados");
  eq(pen.length, 1, "pendientes");
  eq(ver[0].v, rsId, "verificado_por RS");
  eq(pen[0].v, null, "pendiente sin verificador");
});

await check("5. sin aportes/atribución/certificados/evidencias ni hashes/escrow inventados", async () => {
  for (const t of ["aporte", "atribucion", "certificado_donacion", "evidencia"]) eq(await n(t), 0, t);
  eq((await q("SELECT count(*)::int n FROM sello WHERE tx_hash IS NOT NULL OR revocacion_tx_hash IS NOT NULL"))[0].n, 0, "sello");
  eq((await q("SELECT count(*)::int n FROM campana WHERE escrow_id IS NOT NULL OR escrow_tx_hash IS NOT NULL"))[0].n, 0, "campana");
  eq((await q("SELECT count(*)::int n FROM hito WHERE release_tx_hash IS NOT NULL"))[0].n, 0, "hito");
});

await check("6. idempotente: segundo seed no cambia conteos", async () => {
  const antes = await conteos();
  await seed(client, { demo: true, env: ENV, warn: () => {} });
  const despues = await conteos();
  for (const t of TABLAS) eq(despues[t], antes[t], t);
});

await check("7. no reinicia progreso: campaña aprobada sigue aprobada", async () => {
  const g = await grupo2();
  await db.query("UPDATE campana SET estado='aprobada' WHERE titulo=$1", [TITULO]);
  await db.query("UPDATE progreso_curso SET completado=false, fecha=NULL WHERE grupo_id=$1 AND curso_id = (SELECT id FROM curso ORDER BY orden DESC LIMIT 1)", [g.id]);
  await seed(client, { demo: true, env: ENV, warn: () => {} });
  eq((await campana()).estado, "aprobada", "estado campaña");
  eq((await q("SELECT count(*)::int n FROM campana WHERE titulo=$1", [TITULO]))[0].n, 1, "sin duplicar");
  eq((await q("SELECT count(*)::int n FROM progreso_curso WHERE grupo_id=$1 AND completado", [g.id]))[0].n, 2, "progreso intacto");
});

await check("8a. faltan vars demo con RS presente: no lanza, un solo aviso agregado", async () => {
  const { db: d2, client: c2 } = await nuevaDb();
  const avisos = [];
  const env = { SEED_ADMIN_WALLET: ENV.SEED_ADMIN_WALLET, SEED_RS_WALLET: ENV.SEED_RS_WALLET, SEED_GRUPO_WALLET: ENV.SEED_GRUPO_WALLET };
  await seed(c2, { demo: true, env, warn: (m) => avisos.push(m) });
  eq(avisos.length, 1, "avisos");
  for (const v of ["SEED_GRUPO2_WALLET", "SEED_DONADOR_WALLET", "SEED_DONADOR2_WALLET"]) {
    if (!avisos[0].includes(v)) throw new Error(`el aviso no menciona ${v}: ${avisos[0]}`);
  }
  eq((await d2.query("SELECT count(*)::int n FROM donador")).rows[0].n, 0, "sin donadores");
  eq((await d2.query("SELECT count(*)::int n FROM campana")).rows[0].n, 0, "sin campañas");
});

await check("8b. env vacío: no se crean filas demo", async () => {
  const { db: d2, client: c2 } = await nuevaDb();
  await seed(c2, { demo: true, env: {}, warn: () => {} });
  for (const t of ["usuario", "grupo", "campana", "hito", "donador", "sello", "progreso_curso"]) {
    eq((await d2.query(`SELECT count(*)::int n FROM ${t}`)).rows[0].n, 0, t);
  }
});

await check("9. RS == admin no lanza y el demo usa al admin como verificador", async () => {
  const { db: d2, client: c2 } = await nuevaDb();
  const env = { ...ENV, SEED_RS_WALLET: ENV.SEED_ADMIN_WALLET };
  await seed(c2, { demo: true, env, warn: () => {} });
  const adminId = (await d2.query("SELECT id FROM usuario WHERE wallet=$1", [env.SEED_ADMIN_WALLET])).rows[0].id;
  const v = (await d2.query("SELECT verificado_por v FROM donador WHERE estado_verificacion='verificado'")).rows;
  eq(v.length, 1, "verificado");
  eq(v[0].v, adminId, "verificado_por admin");
  eq((await d2.query("SELECT count(*)::int n FROM usuario WHERE rol='rs'")).rows[0].n, 0, "sin rs aparte");
});

for (const estadoGrupo of ["revocado", "en_formacion", "listo"]) {
  await check(`10a. grupo 2 preexistente '${estadoGrupo}': no se crea sello ni campaña`, async () => {
    const { db: d2, client: c2 } = await nuevaDb();
    const uid = (await d2.query("INSERT INTO usuario (rol, wallet, nombre) VALUES ('grupo', $1, 'Previo') RETURNING id", [ENV.SEED_GRUPO2_WALLET])).rows[0].id;
    await d2.query("INSERT INTO grupo (usuario_id, nombre_organizacion, estado_habilitacion) VALUES ($1, 'Ritmo y Reciclaje', $2)", [uid, estadoGrupo]);
    await seed(c2, { demo: true, env: ENV, warn: () => {} });
    await seed(c2, { demo: true, env: ENV, warn: () => {} });
    eq((await d2.query("SELECT estado_habilitacion e FROM grupo WHERE usuario_id=$1", [uid])).rows[0].e, estadoGrupo, "estado intacto");
    eq((await d2.query("SELECT count(*)::int n FROM sello s JOIN grupo g ON g.id=s.grupo_id WHERE g.usuario_id=$1", [uid])).rows[0].n, 0, "sellos");
    eq((await d2.query("SELECT count(*)::int n FROM campana c JOIN grupo g ON g.id=c.grupo_id WHERE g.usuario_id=$1", [uid])).rows[0].n, 0, "campañas");
  });
}

await check("10b. campaña demo retitulada: re-seed no crea una segunda", async () => {
  const { db: d2, client: c2 } = await nuevaDb();
  await seed(c2, { demo: true, env: ENV, warn: () => {} });
  await d2.query("UPDATE campana SET titulo='Otro título' WHERE titulo=$1", [TITULO]);
  await seed(c2, { demo: true, env: ENV, warn: () => {} });
  eq((await d2.query("SELECT count(*)::int n FROM campana")).rows[0].n, 1, "campañas");
});

await check("10c. emisor del sello: RENOVA_ISSUER si existe, si no SEED_RS_WALLET", async () => {
  const emisor = async (env) => {
    const { db: d2, client: c2 } = await nuevaDb();
    await seed(c2, { demo: true, env, warn: () => {} });
    return (await d2.query("SELECT emisor FROM sello")).rows[0].emisor;
  };
  const issuer = w("EMISOR");
  eq(await emisor({ ...ENV, RENOVA_ISSUER: issuer }), issuer, "con RENOVA_ISSUER");
  eq(await emisor(ENV), ENV.SEED_RS_WALLET, "sin RENOVA_ISSUER");
});

await check("10d. segundo seed sobre la misma BD (lock advisory) no falla", async () => {
  await seed(client, { demo: true, env: ENV, warn: () => {} });
  await seed(client, { demo: true, env: ENV, warn: () => {} });
});

let fallos = 0;
for (const [ok, nombre] of resultados) {
  console.log(`${ok ? "OK  " : "FAIL"} ${nombre}`);
  if (!ok) fallos++;
}
console.log(`\n${resultados.length - fallos}/${resultados.length} pruebas pasaron`);
process.exit(fallos ? 1 : 0);
