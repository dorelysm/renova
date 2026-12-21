// Prueba de la lógica de BD de habilitación con PGlite (la parte Stellar está en test-stellar.mjs).
import { PGlite } from "@electric-sql/pglite";
import { migrate, upsertUsuario } from "./lib/db.mjs";
import { registrarEmision, registrarRevocacion, registrarReemision, emisorDeSello, listarGruposHabilitacion, grupoDeUsuario, selloPublicoPorWallet } from "../src/lib/dominio/habilitacion.ts";

const pg = new PGlite();
const ex = {
  async query(sql, params) {
    if (params && params.length) return pg.query(sql, params);
    const res = await pg.exec(sql);
    return res[res.length - 1] ?? { rows: [] };
  },
};
await migrate(ex);

let fallos = 0;
const check = async (n, fn) => {
  try { await fn(); console.log("PASS", n); } catch (e) { fallos++; console.log("FAIL", n, "-", e.message); }
};
const ok = (c, m) => { if (!c) throw new Error(m); };
const W = (c) => "G" + c.repeat(55);

const rs = await upsertUsuario(ex, "admin", W("A"), "RS");
const u1 = await upsertUsuario(ex, "grupo", W("B"), "G1");
const u2 = await upsertUsuario(ex, "grupo", W("C"), "G2");
const g1 = (await ex.query("INSERT INTO grupo (usuario_id, nombre_organizacion, estado_habilitacion) VALUES ($1,'Org 1','listo') RETURNING id", [u1])).rows[0].id;
const g2 = (await ex.query("INSERT INTO grupo (usuario_id, nombre_organizacion) VALUES ($1,'Org 2') RETURNING id", [u2])).rows[0].id;
const cuenta = async (t, id) => Number((await ex.query(`SELECT count(*)::int AS n FROM ${t} WHERE ${t === "auditoria" ? "entidad_id" : "grupo_id"} = $1`, [id])).rows[0].n);

await check("grupoDeUsuario devuelve el grupo y su wallet", async () => {
  const g = await grupoDeUsuario(ex, u1);
  ok(g && g.id === g1 && g.wallet === W("B"), "grupo incorrecto");
  ok((await grupoDeUsuario(ex, rs)) === null, "debía ser null");
});
await check("rechaza grupo no listo", async () => {
  let err = null;
  try { await registrarEmision(ex, { grupoId: g2, aprobadoPor: rs, emisor: W("A"), txHash: "h2" }); } catch (e) { err = e; }
  ok(err, "debía fallar");
  ok((await cuenta("sello", g2)) === 0, "no debe haber sello");
});
await check("emisión cambia estado, crea sello y auditoría", async () => {
  const r = await registrarEmision(ex, { grupoId: g1, aprobadoPor: rs, emisor: W("A"), txHash: "h1" });
  ok(r.creado === true, "creado");
  const g = (await ex.query("SELECT estado_habilitacion, aprobado_en, aprobado_por FROM grupo WHERE id=$1", [g1])).rows[0];
  ok(g.estado_habilitacion === "habilitado" && g.aprobado_en && g.aprobado_por === rs, "estado/aprobado");
  const s = (await ex.query("SELECT * FROM sello WHERE grupo_id=$1", [g1])).rows[0];
  ok(s.asset_code === "RENOVA" && s.estado === "vigente" && s.tx_hash === "h1" && s.emisor === W("A"), "sello");
  const a = (await ex.query("SELECT accion, entidad, usuario_id FROM auditoria WHERE entidad_id=$1", [g1])).rows;
  ok(a.length === 1 && a[0].accion === "aprobar_habilitacion" && a[0].entidad === "grupo" && a[0].usuario_id === rs, "auditoría");
});
await check("selloPublicoPorWallet: datos tras emisión, null si desconocida, sin contacto", async () => {
  await ex.query("UPDATE usuario SET contacto = 'secreto@x.org' WHERE id = $1", [u1]);
  const p = await selloPublicoPorWallet(ex, W("B"));
  ok(p && p.nombre === "Org 1" && p.txHash === "h1" && p.fecha, "datos incorrectos");
  ok(Object.keys(p).sort().join() === "estado,fecha,fechaRevocacion,nombre,revocacionTxHash,txHash", "campos extra");
  ok(p.estado === "vigente" && p.fechaRevocacion === null && p.revocacionTxHash === null, "vigente no debe traer revocación");
  ok(!JSON.stringify(p).includes("secreto"), "filtra contacto");
  ok((await selloPublicoPorWallet(ex, W("Z"))) === null, "debía ser null");
  ok((await selloPublicoPorWallet(ex, W("C"))) === null, "sin sello debía ser null");
});
await check("idempotente: segunda emisión no duplica", async () => {
  const r = await registrarEmision(ex, { grupoId: g1, aprobadoPor: rs, emisor: W("A"), txHash: "h-otro" });
  ok(r.creado === false, "no debía crear");
  ok((await cuenta("sello", g1)) === 1 && (await cuenta("auditoria", g1)) === 1, "duplicados");
  ok((await ex.query("SELECT tx_hash FROM sello WHERE grupo_id=$1", [g1])).rows[0].tx_hash === "h1", "tx_hash cambió");
});
await check("grupo inexistente falla", async () => {
  let err = null;
  try { await registrarEmision(ex, { grupoId: "00000000-0000-0000-0000-000000000000", aprobadoPor: rs, emisor: W("A"), txHash: "x" }); } catch (e) { err = e; }
  ok(err, "debía fallar");
});

await check("revocación: rechaza grupo no habilitado", async () => {
  let err = null;
  try { await registrarRevocacion(ex, { grupoId: g2, revocadoPor: rs, motivo: "incumplimiento", txHash: "r0" }); } catch (e) { err = e; }
  ok(err, "debía fallar");
  ok((await ex.query("SELECT estado_habilitacion FROM grupo WHERE id=$1", [g2])).rows[0].estado_habilitacion === "en_formacion", "estado cambió");
});
await check("revocación cambia estado, guarda hash y audita (motivo recortado a 100)", async () => {
  const motivo = "x".repeat(150);
  const r = await registrarRevocacion(ex, { grupoId: g1, revocadoPor: rs, motivo, txHash: "r1" });
  ok(r.revocado === true, "revocado");
  ok((await ex.query("SELECT estado_habilitacion FROM grupo WHERE id=$1", [g1])).rows[0].estado_habilitacion === "revocado", "grupo");
  const s = (await ex.query("SELECT estado, revocacion_tx_hash, tx_hash FROM sello WHERE grupo_id=$1", [g1])).rows[0];
  ok(s.estado === "revocado" && s.revocacion_tx_hash === "r1" && s.tx_hash === "h1", "sello");
  const a = (await ex.query("SELECT accion, entidad, usuario_id FROM auditoria WHERE entidad_id=$1 AND accion LIKE 'revocar_sello:%'", [g1])).rows;
  ok(a.length === 1 && a[0].accion === "revocar_sello:" + "x".repeat(100) && a[0].entidad === "grupo" && a[0].usuario_id === rs, "auditoría");
});
await check("selloPublicoPorWallet tras revocación: estado, fecha y hash, sin motivo", async () => {
  const p = await selloPublicoPorWallet(ex, W("B"));
  ok(p && p.estado === "revocado" && p.revocacionTxHash === "r1" && p.txHash === "h1", "datos de revocación");
  ok(p.fechaRevocacion && !Number.isNaN(Date.parse(p.fechaRevocacion)), "fecha de revocación");
  ok(!JSON.stringify(p).includes("xxxx") && !JSON.stringify(p).includes("revocar_sello"), "filtra motivo");
  ok(Object.keys(p).sort().join() === "estado,fecha,fechaRevocacion,nombre,revocacionTxHash,txHash", "campos extra");
});
await check("revocación idempotente", async () => {
  const r = await registrarRevocacion(ex, { grupoId: g1, revocadoPor: rs, motivo: "otra vez", txHash: "r-otro" });
  ok(r.revocado === false, "no debía revocar");
  ok((await ex.query("SELECT revocacion_tx_hash FROM sello WHERE grupo_id=$1", [g1])).rows[0].revocacion_tx_hash === "r1", "hash cambió");
  ok(Number((await ex.query("SELECT count(*)::int AS n FROM auditoria WHERE entidad_id=$1 AND accion LIKE 'revocar_sello:%'", [g1])).rows[0].n) === 1, "auditoría duplicada");
});

// Sello de un emisor anterior (#111): se verifica con el emisor guardado, se reemite y se revoca solo en Renova.
const u3 = await upsertUsuario(ex, "grupo", W("D"), "G3");
const g3 = (await ex.query("INSERT INTO grupo (usuario_id, nombre_organizacion, estado_habilitacion) VALUES ($1,'Org 3','listo') RETURNING id", [u3])).rows[0].id;
await registrarEmision(ex, { grupoId: g3, aprobadoPor: rs, emisor: W("Z"), txHash: "viejo" });
await check("emisorDeSello devuelve el emisor guardado (y null sin sello)", async () => {
  ok((await emisorDeSello(ex, W("D"))) === W("Z"), "emisor");
  ok((await emisorDeSello(ex, W("C"))) === null, "sin sello");
});
await check("listarGruposHabilitacion trae el emisor del sello", async () => {
  const f = (await listarGruposHabilitacion(ex)).find((g) => g.id === g3);
  ok(f && f.sello_emisor === W("Z"), "sello_emisor");
});
await check("reemisión: solo grupos habilitados", async () => {
  let err = null;
  try { await registrarReemision(ex, { grupoId: g2, reemitidoPor: rs, emisor: W("A"), txHash: "n0" }); } catch (e) { err = e; }
  ok(err, "debía fallar");
});
await check("reemisión: cambia emisor y hash, deja el sello vigente y audita", async () => {
  const r = await registrarReemision(ex, { grupoId: g3, reemitidoPor: rs, emisor: W("A"), txHash: "nuevo" });
  ok(r.reemitido === true, "reemitido");
  const s = (await ex.query("SELECT emisor, tx_hash, estado FROM sello WHERE grupo_id=$1", [g3])).rows[0];
  ok(s.emisor === W("A") && s.tx_hash === "nuevo" && s.estado === "vigente", "sello");
  ok((await emisorDeSello(ex, W("D"))) === W("A"), "emisor nuevo");
  ok(Number((await ex.query("SELECT count(*)::int AS n FROM auditoria WHERE entidad_id=$1 AND accion = 'reemitir_sello:nuevo'", [g3])).rows[0].n) === 1, "auditoría");
});
await check("reemisión idempotente", async () => {
  const r = await registrarReemision(ex, { grupoId: g3, reemitidoPor: rs, emisor: W("A"), txHash: "nuevo" });
  ok(r.reemitido === false, "no debía repetir");
  ok(Number((await ex.query("SELECT count(*)::int AS n FROM auditoria WHERE entidad_id=$1 AND accion LIKE 'reemitir_sello:%'", [g3])).rows[0].n) === 1, "auditoría duplicada");
});
await check("revocar solo en Renova: sin hash, queda en la bitácora", async () => {
  const r = await registrarRevocacion(ex, { grupoId: g3, revocadoPor: rs, motivo: "Emisor anterior sin clave", txHash: null, soloEnRenova: true });
  ok(r.revocado === true, "revocado");
  const s = (await ex.query("SELECT estado, revocacion_tx_hash FROM sello WHERE grupo_id=$1", [g3])).rows[0];
  ok(s.estado === "revocado" && s.revocacion_tx_hash === null, "sello");
  ok((await ex.query("SELECT estado_habilitacion FROM grupo WHERE id=$1", [g3])).rows[0].estado_habilitacion === "revocado", "grupo");
  const a = (await ex.query("SELECT accion FROM auditoria WHERE entidad_id=$1 AND accion LIKE 'revocar_sello:%'", [g3])).rows;
  ok(a.length === 1 && a[0].accion === "revocar_sello:(solo en Renova) Emisor anterior sin clave", "auditoría");
});

console.log(fallos ? `${fallos} fallos` : "Todo bien");
process.exit(fallos ? 1 : 0);
