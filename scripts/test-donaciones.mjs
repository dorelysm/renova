import { PGlite } from "@electric-sql/pglite";
import { migrate } from "./lib/db.mjs";
import { puedeAportar, registrarAporte, montoFondeado, metaUsdc, reservarAporte, confirmarAporte, marcarAporteFallido, reconciliarPendientes, registrarAceptacionFondo } from "../src/lib/dominio/donaciones.ts";
import { puedeDonar } from "../src/lib/dominio/donadores.ts";
import { montoFondeado as fondeadoCop } from "../src/lib/dominio/campanas.ts";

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
async function rechaza(n, fn, re) {
  await check(n, async () => {
    try { await fn(); } catch (e) { if (re && !re.test(e.message)) throw new Error(`mensaje inesperado: ${e.message}`); return; }
    throw new Error("debía fallar");
  });
}

const ug = await ins("INSERT INTO usuario (wallet, rol, nombre) VALUES ('GG1','grupo','G') RETURNING id", []);
const g = await ins("INSERT INTO grupo (usuario_id, nombre_organizacion, estado_habilitacion) VALUES ($1,'Org','habilitado') RETURNING id", [ug.id]);
const ud = await ins("INSERT INTO usuario (wallet, rol, nombre) VALUES ('GD1','donador','D1') RETURNING id", []);
const d1 = await ins("INSERT INTO donador (usuario_id, nombre_o_razon_social, estado_verificacion) VALUES ($1,'D1','verificado') RETURNING id", [ud.id]);
const ud2 = await ins("INSERT INTO usuario (wallet, rol, nombre) VALUES ('GD2','donador','D2') RETURNING id", []);
const d2 = await ins("INSERT INTO donador (usuario_id, nombre_o_razon_social, estado_verificacion) VALUES ($1,'D2','pendiente') RETURNING id", [ud2.id]);

// Meta: hitos 100000 + 300000 COP a tasa 4000 => 25 + 75 = 100 USDC.
async function campana(estado = "publicada", plazoDias = 30) {
  const c = await ins(
    `INSERT INTO campana (grupo_id, titulo, meta, presupuesto, estado, plazo_financiacion, tasa_cop_usdc)
     VALUES ($1,'C',10,400000,$2, now() + ($3 || ' days')::interval, 4000) RETURNING id`, [g.id, estado, String(plazoDias)]);
  await pg.query("INSERT INTO hito (campana_id, orden, descripcion, monto) VALUES ($1,1,'a',100000),($1,2,'b',300000)", [c.id]);
  return c.id;
}
const estadoDe = async (id) => (await pg.query("SELECT estado FROM campana WHERE id=$1", [id])).rows[0].estado;
const nAportes = async (id) => (await pg.query("SELECT count(*)::int n FROM aporte WHERE campana_id=$1", [id])).rows[0].n;

const c1 = await campana();
await check("meta en USDC = suma de hitos convertidos", async () => eq(await metaUsdc(client, c1), 100, "meta"));
await check("registrar aporte confirmado no activa la campaña", async () => {
  const a = await registrarAporte(client, { campanaId: c1, donadorId: d1.id, monto: 40, txHash: "H1", anonimo: true });
  eq(a.repetido, false, "repetido"); eq(a.metaAlcanzada, false, "meta");
  eq(await montoFondeado(client, c1), 40, "fondeado"); eq(await estadoDe(c1), "publicada", "estado");
  eq((await pg.query("SELECT anonimo FROM aporte WHERE tx_hash='H1'")).rows[0].anonimo, true, "anonimo");
});
await check("monto fondeado en COP equivalente (campanas.ts)", async () => eq(await fondeadoCop(client, c1), 160000, "cop"));
await check("registrarAporte idempotente por tx_hash", async () => {
  const a = await registrarAporte(client, { campanaId: c1, donadorId: d1.id, monto: 40, txHash: "H1", anonimo: true });
  eq(a.repetido, true, "repetido"); eq(await nAportes(c1), 1, "filas"); eq(await montoFondeado(client, c1), 40, "fondeado");
});
await rechaza("mismo hash en otro donador se rechaza", () => registrarAporte(client, { campanaId: c1, donadorId: d2.id, monto: 40, txHash: "H1", anonimo: false }), /otro aporte/);
await check("un aporte fallido previo se puede reintentar sin duplicar", async () => {
  await pg.query("INSERT INTO aporte (campana_id, donador_id, monto_usdc, tx_hash, estado) VALUES ($1,$2,10,'HF','fallido')", [c1, d1.id]);
  eq(await montoFondeado(client, c1), 40, "fallido no cuenta");
  await registrarAporte(client, { campanaId: c1, donadorId: d1.id, monto: 10, txHash: "HF", anonimo: false });
  eq(await nAportes(c1), 2, "filas"); eq(await montoFondeado(client, c1), 50, "fondeado");
});
await check("monto mayor al restante se rechaza", async () => {
  const r = await puedeAportar(client, c1, 50.0000001);
  eq(r.ok, false, "ok"); if (!/falta/.test(r.error)) throw new Error(r.error);
  eq((await puedeAportar(client, c1, 50)).ok, true, "exacto permitido");
});
await check("monto cero, negativo, NaN o con más de 7 decimales se rechaza", async () => {
  for (const m of [0, -1, NaN, "5", 1.12345678]) eq((await puedeAportar(client, c1, m)).ok, false, `monto ${m}`);
});
await check("transición a en_ejecucion exactamente al alcanzar la meta", async () => {
  const a = await registrarAporte(client, { campanaId: c1, donadorId: d1.id, monto: 49.9999999, txHash: "H2", anonimo: false });
  eq(a.metaAlcanzada, false, "aún no"); eq(await estadoDe(c1), "publicada", "estado previo");
  const b = await registrarAporte(client, { campanaId: c1, donadorId: d1.id, monto: 0.0000001, txHash: "H3", anonimo: false });
  eq(b.metaAlcanzada, true, "meta"); eq(await estadoDe(c1), "en_ejecucion", "estado");
  const h = (await pg.query("SELECT usuario_id FROM historial_estado WHERE campana_id=$1 AND estado_nuevo='en_ejecucion'", [c1])).rows;
  eq(h.length, 1, "historial"); eq(h[0].usuario_id, null, "usuario del sistema");
});
await check("reintentar el aporte que cerró la meta no duplica el historial", async () => {
  await registrarAporte(client, { campanaId: c1, donadorId: d1.id, monto: 0.0000001, txHash: "H3", anonimo: false });
  eq((await pg.query("SELECT count(*)::int n FROM historial_estado WHERE campana_id=$1 AND estado_nuevo='en_ejecucion'", [c1])).rows[0].n, 1, "historial");
});
await check("campaña en_ejecucion ya no admite aportes", async () => eq((await puedeAportar(client, c1, 1)).ok, false, "ok"));
await check("campaña no publicada se rechaza", async () => {
  const c = await campana("aprobada");
  const r = await puedeAportar(client, c, 1); eq(r.ok, false, "ok");
});
await check("plazo vencido se rechaza", async () => {
  const c = await campana("publicada", -1);
  const r = await puedeAportar(client, c, 1); eq(r.ok, false, "ok"); if (!/plazo/.test(r.error)) throw new Error(r.error);
});
await check("donador no verificado no puede donar (puedeDonar)", async () => {
  eq(await puedeDonar(client, ud2.id), false, "pendiente"); eq(await puedeDonar(client, ud.id), true, "verificado");
});

// --- Reserva pendiente antes de enviar, sobrefondeo y reconciliación ---
const cR = await campana();
const estAp = async (h) => (await pg.query("SELECT estado FROM aporte WHERE tx_hash=$1", [h])).rows[0]?.estado;
await check("reservar crea 'pendiente' y cuenta para el restante sin contar como fondeado", async () => {
  const r = await reservarAporte(client, { campanaId: cR, donadorId: d1.id, monto: "60", txHash: "P1", anonimo: false });
  eq(r.estado, "pendiente", "estado"); eq(r.repetido, false, "repetido");
  eq(await montoFondeado(client, cR), 0, "fondeado");
  eq((await puedeAportar(client, cR, 41)).ok, false, "41 excede"); eq((await puedeAportar(client, cR, 40)).ok, true, "40 cabe");
});
await check("reservar es idempotente por tx_hash", async () => {
  const r = await reservarAporte(client, { campanaId: cR, donadorId: d1.id, monto: 60, txHash: "P1", anonimo: false });
  eq(r.repetido, true, "repetido"); eq(await nAportes(cR), 1, "filas");
});
await rechaza("segunda reserva que supera la meta (carrera) se rechaza", () =>
  reservarAporte(client, { campanaId: cR, donadorId: d1.id, monto: 50, txHash: "P2", anonimo: false }), /falta por financiar/);
await check("la reserva rechazada no deja fila", async () => eq(await estAp("P2"), undefined, "P2"));
await check("reserva dentro del cupo restante se acepta", async () => {
  await reservarAporte(client, { campanaId: cR, donadorId: d1.id, monto: 40, txHash: "P3", anonimo: false });
  eq(await estAp("P3"), "pendiente", "P3");
});
await rechaza("reserva sobre campaña no publicada/vencida se revalida dentro de la transacción", async () => {
  const cv = await campana("publicada", -1);
  await reservarAporte(client, { campanaId: cv, donadorId: d1.id, monto: 1, txHash: "PV", anonimo: false });
}, /plazo/);
await check("pendiente de más de 15 min deja de reservar cupo", async () => {
  await pg.query("UPDATE aporte SET fecha = now() - interval '20 minutes' WHERE tx_hash='P3'");
  eq((await puedeAportar(client, cR, 40)).ok, true, "libre otra vez");
  await pg.query("UPDATE aporte SET fecha = now() WHERE tx_hash='P3'");
});
await check("confirmarAporte: pendiente -> confirmado, idempotente, y transición al llegar a la meta", async () => {
  const a = await confirmarAporte(client, "P1"); eq(a.repetido, false, "rep"); eq(a.metaAlcanzada, false, "meta");
  const b = await confirmarAporte(client, "P3"); eq(b.metaAlcanzada, true, "meta"); eq(await estadoDe(cR), "en_ejecucion", "estado");
  const c = await confirmarAporte(client, "P3"); eq(c.repetido, true, "repetido");
  eq((await pg.query("SELECT count(*)::int n FROM historial_estado WHERE campana_id=$1 AND estado_nuevo='en_ejecucion'", [cR])).rows[0].n, 1, "historial");
  eq(await montoFondeado(client, cR), 100, "fondeado");
});
await rechaza("confirmarAporte de un hash desconocido falla", () => confirmarAporte(client, "NOEXISTE"), /no encontrado/);
await check("marcarAporteFallido libera el cupo y no toca confirmados", async () => {
  const c = await campana();
  await reservarAporte(client, { campanaId: c, donadorId: d1.id, monto: 100, txHash: "F1", anonimo: false });
  eq((await puedeAportar(client, c, 1)).ok, false, "lleno");
  eq(await marcarAporteFallido(client, "F1"), true, "marcó"); eq((await puedeAportar(client, c, 100)).ok, true, "libre");
  eq(await marcarAporteFallido(client, "H1"), false, "confirmado intacto");
});
await check("reconciliar: exitosa confirma, fallida y 404 viejo -> fallido, reciente sin cambio", async () => {
  const c = await campana();
  const mk = (h, m, min) => pg.query("INSERT INTO aporte (campana_id, donador_id, monto_usdc, tx_hash, estado, fecha) VALUES ($1,$2,$3,$4,'pendiente', now() - ($5 || ' minutes')::interval)", [c, d1.id, m, h, String(min)]);
  await mk("R_OK", 10, 3); await mk("R_FAIL", 10, 3); await mk("R_404_VIEJO", 10, 20); await mk("R_404_NUEVO", 10, 5); await mk("R_RECIENTE", 10, 1);
  const red = { R_OK: "exitosa", R_FAIL: "fallida", R_404_VIEJO: "no_encontrada", R_404_NUEVO: "no_encontrada", R_RECIENTE: "exitosa" };
  const r = await reconciliarPendientes(client, async (h) => red[h]);
  eq(r.confirmados, 1, "confirmados"); eq(r.fallidos, 2, "fallidos"); eq(r.revisados, 4, "revisados");
  eq(await estAp("R_OK"), "confirmado", "ok"); eq(await estAp("R_FAIL"), "fallido", "fail"); eq(await estAp("R_404_VIEJO"), "fallido", "viejo");
  eq(await estAp("R_404_NUEVO"), "pendiente", "nuevo"); eq(await estAp("R_RECIENTE"), "pendiente", "reciente");
  const r2 = await reconciliarPendientes(client, async (h) => red[h]);
  eq(r2.confirmados, 0, "idempotente");
});
await check("reconciliar: monto_distinto sigue pendiente (aun vencida la reserva) y recibe los datos a verificar", async () => {
  const c = await campana();
  await pg.query("UPDATE campana SET escrow_id='CESCROW' WHERE id=$1", [c]);
  await pg.query("INSERT INTO aporte (campana_id, donador_id, monto_usdc, tx_hash, estado, fecha) VALUES ($1,$2,12.5,'R_DIST','pendiente', now() - interval '20 minutes')", [c, d1.id]);
  let datos;
  const logs = []; const original = console.error; console.error = (...a) => logs.push(a.join(" "));
  let r;
  try {
    r = await reconciliarPendientes(client, async (h, d) => { if (h !== "R_DIST") return "desconocido"; datos = d; return "monto_distinto"; });
  } finally { console.error = original; }
  eq(r.confirmados, 0, "confirmados"); eq(r.fallidos, 0, "fallidos"); eq(r.errores, 0, "errores");
  eq(await estAp("R_DIST"), "pendiente", "estado"); eq(await montoFondeado(client, c), 0, "fondeado");
  eq(Number(datos.monto), 12.5, "monto"); eq(datos.escrowId, "CESCROW", "escrow"); eq(datos.wallet, "GD1", "wallet");
  if (!logs.some((l) => l.includes("R_DIST"))) throw new Error("no se registró para revisión");
});
await check("reservar: previo=false en fila nueva; true solo en pendiente (fresca o vencida); false en fallida y confirmada", async () => {
  const p = { campanaId: await campana(), donadorId: d1.id, monto: 1, txHash: "PREVIO1", anonimo: false };
  const reservar = () => reservarAporte(client, p);
  eq((await reservar()).previo, false, "nueva");
  eq((await reservar()).previo, true, "pendiente fresca");
  await pg.query("UPDATE aporte SET fecha = now() - interval '20 minutes' WHERE tx_hash='PREVIO1'");
  const v = await reservar(); eq(v.previo, true, "pendiente vencida"); eq(v.repetido, false, "vencida se renueva");
  eq(await marcarAporteFallido(client, "PREVIO1"), true, "marcó");
  const f = await reservar(); eq(f.previo, false, "fallida"); eq(f.estado, "pendiente", "vuelve a pendiente");
  await confirmarAporte(client, "PREVIO1");
  eq((await reservar()).previo, false, "confirmada");
});
await check("registrarAceptacionFondo inserta una sola fila de auditoría por aporte", async () => {
  const ap = await reservarAporte(client, { campanaId: await campana(), donadorId: d1.id, monto: 1, txHash: "ACEPTA1", anonimo: false });
  eq(await registrarAceptacionFondo(client, ap.id, ud.id), true, "primera");
  eq(await registrarAceptacionFondo(client, ap.id, ud.id), false, "repetida");
  const n = (await pg.query("SELECT count(*)::int n FROM auditoria WHERE accion='acepta_fondo_rs' AND entidad='aporte' AND entidad_id=$1 AND usuario_id=$2", [ap.id, ud.id])).rows[0].n;
  eq(n, 1, "filas");
});

for (const [ok, n] of res) console.log(`${ok ? "OK  " : "FALLA"} ${n}`);
const fallas = res.filter(([ok]) => !ok).length;
console.log(`${res.length - fallas}/${res.length} pruebas pasaron`);
process.exit(fallas ? 1 : 0);
