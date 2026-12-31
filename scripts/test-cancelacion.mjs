// Cancelación y traslado al Fondo de RS (RF-49, RF-50). PGlite, sin red: fetch, sesión, BD y saldo son simulados.
import { PGlite } from "@electric-sql/pglite";
import { registerHooks } from "node:module";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { Account, Address, Contract, Keypair, Networks, StrKey, TransactionBuilder, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { migrate } from "./lib/db.mjs";

const T = (globalThis.__T = { u: null, db: null, saldo: 0n, escrow: null, txs: new Map(), llamadas: [], enviados: [] });
const SRC = new URL("../src/", import.meta.url);
const STUBS = {
  "@/lib/db": "export const db = () => globalThis.__T.db;",
  "next/server": "export const connection = async () => {};",
  "@/lib/auth/session": "export const requireRole = async () => globalThis.__T.u;",
  "@/lib/dominio/campanas-db": "export const conConexion = async (fn) => fn(globalThis.__T.db);",
  "@/lib/stellar/auditoria-red": "export const leerSaldoStroops = async () => { globalThis.__T.llamadas.push('rpc'); return globalThis.__T.saldo; };",
};
registerHooks({
  resolve(spec, ctx, next) {
    if (spec in STUBS && ctx.parentURL?.startsWith(SRC.href)) return { url: `stub:${spec}`, shortCircuit: true };
    const base = spec.startsWith("@/")
      ? new URL(spec.slice(2), SRC)
      : spec.startsWith(".") && ctx.parentURL?.startsWith(SRC.href) ? new URL(spec, ctx.parentURL) : null;
    if (base) {
      for (const ext of ["", ".ts"]) {
        const u = new URL(base.href + ext);
        if (u.pathname.endsWith(".ts") && existsSync(fileURLToPath(u))) return { url: u.href, shortCircuit: true };
      }
    }
    return next(spec, ctx);
  },
  load(url, ctx, next) {
    if (url.startsWith("stub:")) return { format: "module", source: STUBS[url.slice(5)], shortCircuit: true };
    if (url.startsWith(SRC.href)) {
      const source = ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
      }).outputText;
      return { format: "module", source, shortCircuit: true };
    }
    return next(url, ctx);
  },
});
const cargar = (r) => import(new URL(r, SRC).href);
const C = await cargar("lib/dominio/cancelacion.ts");
const D = await cargar("lib/dominio/donaciones.ts");
const E = await cargar("lib/dominio/evidencias.ts");
const L = await cargar("lib/dominio/liberacion.ts");
const S = await cargar("lib/dominio/especie.ts");
const X = await cargar("lib/stellar/xdr-escrow.ts");
const { armarDeployEscrow } = await cargar("lib/dominio/escrow.ts");
const { POST: cancelar } = await cargar("app/api/campanas/cancelar/route.ts");
const { POST: preparar } = await cargar("app/api/escrow/traslado/preparar/route.ts");
const { POST: confirmar } = await cargar("app/api/escrow/traslado/confirmar/route.ts");
const { POST: aportar } = await cargar("app/api/aportes/confirmar/route.ts");
const { POST: liberar } = await cargar("app/api/escrow/hito/liberar/confirmar/route.ts");

// ---------- red simulada ----------
process.env.TRUSTLESS_API_URL = "https://tw.invalid";
process.env.TRUSTLESS_API_KEY = "clave-de-prueba";
delete process.env.RENOVA_WALLET_FONDO;
const USDC = { asset_code: "USDC", asset_issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" };
const json = (c, status = 200) => new Response(JSON.stringify(c), { status });
globalThis.fetch = async (url, init) => {
  const u = new URL(String(url));
  T.llamadas.push(u.pathname);
  if (u.host === "tw.invalid") {
    if (u.pathname === "/helper/get-escrow-by-contract-ids") return json([T.escrow]);
    if (u.pathname === "/helper/send-transaction") {
      const { signedXdr } = JSON.parse(init.body);
      T.enviados.push(signedXdr);
      const tx = TransactionBuilder.fromXDR(signedXdr, Networks.TESTNET);
      T.txs.set(Buffer.from(tx.hash()).toString("hex"), T.proximaSalida ?? []);
      return json({ status: "SUCCESS" });
    }
    T.cuerpo = JSON.parse(init.body);
    return json({ unsignedTransaction: (T.alterar ?? sinFirmar)(u.pathname, T.cuerpo) });
  }
  const m = /\/transactions\/([0-9a-f]{64})(\/operations)?$/.exec(u.pathname);
  if (!m) throw new Error(`fetch inesperado: ${u}`);
  if (T.antes) { const f = T.antes; T.antes = null; await f(); }
  if (!T.txs.has(m[1])) return json({}, 404);
  return m[2] ? json({ _embedded: { records: [{ asset_balance_changes: T.txs.get(m[1]) }] } }) : json({ successful: true });
};

// ---------- base de datos ----------
const pg = new PGlite();
const db = { async query(s, p) { if (p?.length) return pg.query(s, p); const r = await pg.exec(s); return r[r.length - 1] ?? { rows: [] }; } };
T.db = db;
await migrate(db);
const uno = async (s, p) => (await pg.query(s, p)).rows[0];
const kpRs = Keypair.random(), kpGrupo = Keypair.random(), kpPlat = Keypair.random();
const RS = kpRs.publicKey(), GRUPO = kpGrupo.publicKey(), PLAT = kpPlat.publicKey();
const usuario = async (wallet, rol) => (await uno("INSERT INTO usuario (wallet,rol,nombre) VALUES ($1,$2,'n') RETURNING id", [wallet, rol])).id;
const rs = await usuario(RS, "rs"), ug = await usuario(GRUPO, "grupo"), uOtro = await usuario("GOTRO", "grupo"), ud = await usuario("GDON", "donador");
const g = (await uno("INSERT INTO grupo (usuario_id,nombre_organizacion,estado_habilitacion) VALUES ($1,'O','habilitado') RETURNING id", [ug])).id;
const don = (await uno("INSERT INTO donador (usuario_id,nombre_o_razon_social,estado_verificacion) VALUES ($1,'D','verificado') RETURNING id", [ud])).id;
const PASADO = "2000-01-01", FUTURO = "2999-01-01";
const camp = async (estado, plazo = FUTURO, escrow = null) => (await uno(
  "INSERT INTO campana (grupo_id,titulo,meta,presupuesto,estado,tasa_cop_usdc,plazo_financiacion,escrow_id) VALUES ($1,'C',1,100000,$2,1000,$3,$4) RETURNING id",
  [g, estado, plazo, escrow])).id;
const hito = async (c, orden, estado = "pendiente") => (await uno(
  "INSERT INTO hito (campana_id,orden,descripcion,monto,estado) VALUES ($1,$2,'h',50000,$3) RETURNING id", [c, orden, estado])).id;
const estadoDe = async (id) => (await uno("SELECT estado FROM campana WHERE id=$1", [id])).estado;

const res = [];
const NINGUNA = "00000000-0000-0000-0000-000000000000";
async function check(n, fn) { try { await fn(); res.push([true, n]); } catch (e) { res.push([false, `${n} -> ${e.message}`]); } }
const eq = (a, b, m = "") => { if (a !== b) throw new Error(`${m} esperado ${b}, obtenido ${a}`); };
async function falla(fn, re) {
  try { await fn(); } catch (e) { if (re && !re.test(e.message)) throw new Error(`mensaje inesperado: ${e.message}`); return; }
  throw new Error("debía fallar");
}
const pedir = async (ruta, cuerpo) => { const r = await ruta(new Request("http://t", { method: "POST", body: JSON.stringify(cuerpo) })); return { status: r.status, ...(await r.json()) }; };

// ---------- reglas de cancelación ----------
await check("cancelar: cada categoría en sus estados válidos", async () => {
  for (const [e, p, cat] of [["publicada", PASADO, "plazo_vencido"], ["publicada", PASADO, "detenida"], ["publicada", FUTURO, "detenida"], ["en_ejecucion", FUTURO, "detenida"], ["en_ejecucion", PASADO, "evidencia_rechazada"]]) {
    const id = await camp(e, p);
    await C.cancelarCampana(db, id, rs, cat);
    eq(await estadoDe(id), "cancelada", `${e}/${cat}`);
  }
});
await check("cancelar: combinaciones inválidas no cambian nada", async () => {
  for (const [e, p, cat] of [["publicada", FUTURO, "plazo_vencido"], ["publicada", null, "plazo_vencido"], ["publicada", PASADO, "evidencia_rechazada"], ["en_ejecucion", PASADO, "plazo_vencido"],
    ["borrador", PASADO, "detenida"], ["aprobada", PASADO, "detenida"], ["completada", PASADO, "detenida"], ["cancelada", PASADO, "detenida"], ["publicada", PASADO, "otra"], ["publicada", PASADO, "__proto__"]]) {
    const id = await camp(e, p);
    await falla(() => C.cancelarCampana(db, id, rs, cat));
    eq(await estadoDe(id), e, `${e}/${cat}`);
  }
  await falla(() => C.cancelarCampana(db, NINGUNA, rs, "detenida"), /no encontrada/);
});
await check("cancelar: nota privada (ni historial ni auditoría) y límite de 2000", async () => {
  const id = await camp("publicada");
  await falla(() => C.cancelarCampana(db, id, rs, "detenida", "x".repeat(2001)), /2000/);
  await C.cancelarCampana(db, id, rs, "detenida", "SECRETO");
  const t = JSON.stringify([(await pg.query("SELECT * FROM historial_estado")).rows, (await pg.query("SELECT * FROM auditoria")).rows]);
  if (t.includes("SECRETO")) throw new Error("la nota se filtró");
  if (!t.includes("campana:cancelada")) throw new Error("sin auditoría");
});
await check("cancelar (ruta): RS recibe ok; repetir da 409", async () => {
  T.u = { id: rs, rol: "rs", wallet: RS };
  const id = await camp("publicada");
  eq((await pedir(cancelar, { campanaId: id, categoria: "detenida" })).status, 200);
  eq((await pedir(cancelar, { campanaId: id, categoria: "detenida" })).status, 409);
  eq((await pedir(cancelar, { campanaId: "x" })).status, 400);
});
await check("cancelar (ruta): exige el rol rs", async () => {
  if (!/requireRole\("rs"\)/.test(readFileSync(new URL("app/api/campanas/cancelar/route.ts", SRC), "utf8"))) throw new Error("rol");
});

// ---------- bloqueos tras cancelar ----------
const cb = await camp("publicada", FUTURO, "CB");
const hEv = await hito(cb, 1, "evidencia_enviada");
const hAp = await hito(cb, 2, "aprobado");
const ev = (await uno("INSERT INTO evidencia (hito_id,archivo_key,sha256,descripcion,cumple_privacidad) VALUES ($1,'k','a','d',true) RETURNING id", [hEv])).id;
const especie = { campanaId: cb, descripcion: "Sillas", valorEstimado: 10, municipio: "Cali" };
const previa = await S.registrarDonacionEspecie(db, ud, especie);
await D.reservarAporte(db, { campanaId: cb, donadorId: don, monto: 10, txHash: "TARDE", anonimo: false });
await C.cancelarCampana(db, cb, rs, "detenida");
await check("cancelada: rechaza donación nueva", () => falla(() => D.reservarAporte(db, { campanaId: cb, donadorId: don, monto: 1, txHash: "NUEVA", anonimo: false }), /no está abierta/));
await check("cancelada: rechaza subir evidencia", () => falla(() => E.registrarEvidencia(db, { hitoId: hEv, usuarioId: ug, archivoKey: "k2", sha256: "b", descripcion: "d", cumplePrivacidad: true }), /no admite/));
await check("cancelada: rechaza aprobar/rechazar evidencia", async () => {
  await falla(() => E.revisarHito(db, hEv, "aprobar", rs, [ev]), /cancelada/);
  await falla(() => E.revisarHito(db, hEv, "rechazar", rs, [ev], "motivo"), /cancelada/);
});
await check("cancelada: rechaza completar, aprobar y liberar en escrow", async () => {
  await falla(() => L.verificarCompletable(db, hEv, ug), /cancelada/);
  await falla(() => L.verificarAprobable(db, hAp), /cancelada/);
  await falla(() => L.verificarLiberable(db, hAp), /cancelada/);
});
await check("cancelada: rechaza nueva donación en especie; la registrada puede avanzar", async () => {
  await falla(() => S.registrarDonacionEspecie(db, ud, especie), /no recibe/);
  await S.avanzarDonacion(db, previa, "validada", { usuarioId: rs, rol: "rs" });
});
await check("cancelada: donación ya firmada que llega tarde se registra sin cambiar estado", async () => {
  eq((await D.confirmarAporte(db, "TARDE")).estado, "confirmado");
  eq(await estadoDe(cb), "cancelada");
});
await check("cancelada: liberación que ya entró en la red se registra sin completar la campaña", async () => {
  eq((await L.registrarLiberacion(db, hAp, "TXL", rs)).campanaCompletada, false);
  eq(await estadoDe(cb), "cancelada");
});

// ---------- siguientePaso ----------
const h = (m, o = {}) => ({ montoStroops: BigInt(m), liberado: false, resuelto: false, disputado: false, ...o });
const paso = (hs, s) => { const p = C.siguientePaso(hs, BigInt(s)); return p.tipo === "terminado" ? p.tipo : `${p.tipo}:${p.indice}:${p.montoStroops}`; };
await check("siguientePaso: fondeo parcial y liberados omitidos", async () => {
  const a = [h(50, { liberado: true }), h(50), h(50)];
  eq(paso(a, 70), "disputar:1:50");
  a[1].disputado = true; eq(paso(a, 70), "resolver:1:50");
  a[1].resuelto = true; eq(paso(a, 20), "disputar:2:20");
  a[2].disputado = true; eq(paso(a, 20), "resolver:2:20");
});
await check("siguientePaso: sin saldo nunca disputa", async () => {
  eq(paso([h(50), h(50)], 0), "terminado");
  eq(paso([h(50)], -1), "terminado");
});
await check("siguientePaso: sobrante se retira solo con todo cerrado; primero lo ya disputado", async () => {
  eq(paso([h(50, { resuelto: true }), h(50, { liberado: true })], 5), "retirar:null:5");
  eq(paso([h(50), h(50, { disputado: true })], 80), "resolver:1:50");
});
await check("disputante: platformAddress distinta, o el grupo", async () => {
  const r = { platformAddress: PLAT, serviceProvider: GRUPO, disputeResolver: RS };
  const admin = { id: rs, rol: "admin", wallet: RS }, grupo = { id: ug, rol: "grupo", wallet: GRUPO };
  eq(C.firmanteDelPaso("disputar", admin, r, ug), PLAT);
  await falla(() => C.firmanteDelPaso("disputar", grupo, r, ug), /RS/);
  const sin = { ...r, platformAddress: RS };
  eq(C.firmanteDelPaso("disputar", grupo, sin, ug), GRUPO);
  await falla(() => C.firmanteDelPaso("disputar", admin, sin, ug), /grupo/);
  await falla(() => C.firmanteDelPaso("disputar", { ...grupo, id: uOtro }, sin, ug), /grupo/);
  await falla(() => C.firmanteDelPaso("resolver", grupo, sin, ug), /RS/);
  await falla(() => C.firmanteDelPaso("retirar", { ...admin, wallet: PLAT }, sin, ug), /resolutora/);
});
await check("walletOpcional y platformAddress de escrows nuevos", async () => {
  eq(C.walletOpcional("X", "  "), null);
  eq(C.walletOpcional("X", ` ${PLAT} `), PLAT);
  await falla(() => C.walletOpcional("X", "GABC"), /no es una dirección/);
  const c = { id: "c", titulo: "T", descripcion: "", grupoWallet: GRUPO, presupuesto: 100, tasa: 1, hitos: [{ descripcion: "h", monto: 100 }] };
  eq(armarDeployEscrow(c, RS, PLAT).roles.platformAddress, PLAT);
  eq(armarDeployEscrow(c, RS).roles.platformAddress, RS);
  eq(armarDeployEscrow(c, RS, PLAT).roles.disputeResolver, RS);
});

// ---------- XDR ----------
const ESC = StrKey.encodeContract(Buffer.alloc(32, 7)), OTRO_C = StrKey.encodeContract(Buffer.alloc(32, 9));
const OTRA = Keypair.random().publicKey();
const addr = (a) => new Address(a).toScVal();
const u32 = (n) => nativeToScVal(n, { type: "u32" });
const mapa = (es) => xdr.ScVal.scvMap(es.map(([a, m]) => new xdr.ScMapEntry({ key: addr(a), val: nativeToScVal(m, { type: "i128" }) })));
let seq = 1;
function firmar(kp, fn, args, { contrato = ESC, firmante = kp } = {}) {
  const tx = new TransactionBuilder(new Account(kp.publicKey(), String(seq++)), { fee: "100", networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(contrato).call(fn, ...args)).setTimeout(300).build();
  tx.sign(firmante);
  return tx.toXDR();
}
const disputa = (kp, i, o, quien = kp.publicKey()) => firmar(kp, "dispute_milestone", [u32(i), addr(quien)], o);
const resolver = (i, monto, destino = RS, o) => firmar(kpRs, "resolve_milestone_dispute", [addr(RS), u32(i), addr(OTRA), mapa([[destino, monto]])], o);
const retiro = (monto, destino = RS) => firmar(kpRs, "withdraw_remaining_funds", [addr(RS), addr(OTRA), mapa([[destino, monto]])]);
await check("validador: rechaza firmante, destino, contrato, función y forma incorrectos", async () => {
  const v = (p, x, fuente = RS) => X.validarXdrTraslado(x, { paso: p, fuente, escrowId: ESC, destino: RS });
  eq(v("disputar", disputa(kpGrupo, 2), GRUPO).indice, 2);
  eq(v("resolver", resolver(1, 5n)).montoStroops, 5n);
  eq(v("retirar", retiro(9n)).montoStroops, 9n);
  await falla(() => v("disputar", disputa(kpGrupo, 0), RS), /wallet/);
  await falla(() => v("disputar", disputa(kpGrupo, 0, { firmante: kpRs }), GRUPO), /firmada/);
  await falla(() => v("disputar", disputa(kpGrupo, 0, {}, OTRA), GRUPO), /operaciones/);
  await falla(() => v("disputar", disputa(kpGrupo, 0, { contrato: OTRO_C }), GRUPO), /escrow/);
  await falla(() => v("disputar", resolver(0, 1n)), /función/);
  await falla(() => v("resolver", resolver(0, 1n, OTRA)), /Fondo/);
  await falla(() => v("resolver", resolver(0, 0n)), /operaciones/);
  await falla(() => v("retirar", retiro(1n, OTRA)), /Fondo/);
  await falla(() => v("retirar", firmar(kpRs, "withdraw_remaining_funds", [addr(RS), addr(OTRA)])), /operaciones/);
});

function sinFirmar(ruta, c) {
  const fuente = c.signer ?? c.disputeResolver;
  const dist = () => mapa(c.distributions.map((d) => [d.address, BigInt(Math.round(d.amount * 1e7))]));
  const [fn, args] = ruta.endsWith("/dispute-milestone") ? ["dispute_milestone", [u32(Number(c.milestoneIndex)), addr(fuente)]]
    : ruta.endsWith("/resolve-milestone-dispute") ? ["resolve_milestone_dispute", [addr(fuente), u32(Number(c.milestoneIndex)), addr(OTRA), dist()]]
    : ["withdraw_remaining_funds", [addr(fuente), addr(OTRA), dist()]];
  return new TransactionBuilder(new Account(fuente, String(seq++)), { fee: "100", networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(c.contractId).call(fn, ...args)).setTimeout(300).build().toXDR();
}

// ---------- registro ----------
await check("registro idempotente (disputa, traslado, intento)", async () => {
  const id = await camp("en_ejecucion");
  await falla(() => C.registrarTraslado(db, { campanaId: id, hitoIndex: 0, monto: "1", destino: RS, txHash: "r", usuarioId: rs }), /no está cancelada/);
  await C.cancelarCampana(db, id, rs, "detenida");
  const a = { paso: "disputar", indice: 0, destino: null, hash: "a".repeat(64), usuarioId: rs };
  const b = { paso: "resolver", indice: 0, destino: RS, hash: "b".repeat(64), usuarioId: rs };
  for (const i of [a, a, b]) await C.registrarIntento(db, id, i);
  eq((await C.intentosPendientes(db, id)).length, 2);
  await C.registrarDisputa(db, id, 0, a.hash, rs); await C.registrarDisputa(db, id, 0, a.hash, rs);
  const t = { campanaId: id, hitoIndex: 0, monto: "1", destino: RS, txHash: b.hash, usuarioId: rs };
  eq(await C.registrarTraslado(db, t), true); eq(await C.registrarTraslado(db, t), false);
  eq((await C.intentosPendientes(db, id)).length, 0);
  eq((await uno("SELECT count(*)::int n FROM auditoria WHERE entidad_id=$1 AND accion LIKE 'disputar_hito:%'", [id])).n, 1);
  eq((await uno("SELECT count(*)::int n FROM transferencia_fondo WHERE campana_id=$1", [id])).n, 1);
});

// ---------- rutas de traslado ----------
const comoRs = () => (T.u = { id: rs, rol: "rs", wallet: RS });
const comoGrupo = () => (T.u = { id: ug, rol: "grupo", wallet: GRUPO });
const ct = await camp("publicada", FUTURO, ESC);
await hito(ct, 1); await hito(ct, 2);
await C.cancelarCampana(db, ct, rs, "detenida");
T.escrow = { roles: { platformAddress: RS, serviceProvider: GRUPO, disputeResolver: RS }, milestones: [{ amount: 50, flags: {} }, { amount: 50, flags: {} }] };
T.saldo = 600000000n; // 60 USDC: fondeo parcial
const salida = (monto, neto, com) => [{ type: "transfer", from: ESC, to: RS, amount: neto, ...USDC }, { type: "transfer", from: ESC, to: OTRA, amount: com, ...USDC }];

await check("SIMULADO-: preparar y confirmar no llaman a Trustless Work ni a la red", async () => {
  const id = await camp("publicada", FUTURO, "SIMULADO-1");
  await C.cancelarCampana(db, id, rs, "detenida");
  comoRs(); T.llamadas.length = 0;
  eq((await pedir(preparar, { campanaId: id })).status, 409);
  eq((await pedir(confirmar, { campanaId: id, paso: "retirar", xdr: retiro(1n) })).status, 409);
  eq(T.llamadas.length, 0, "llamadas");
});
await check("preparar: el grupo abre la disputa; RS y otro grupo no", async () => {
  comoRs(); eq((await pedir(preparar, { campanaId: ct })).status, 409);
  T.u = { id: uOtro, rol: "grupo", wallet: GRUPO }; eq((await pedir(preparar, { campanaId: ct })).status, 404);
  comoGrupo(); const r = await pedir(preparar, { campanaId: ct });
  eq(r.paso, "disputar"); eq(T.cuerpo.signer, GRUPO); eq(T.cuerpo.milestoneIndex, "0");
});
await check("preparar: con platformAddress distinta, la abre RS con esa wallet", async () => {
  T.escrow.roles.platformAddress = PLAT;
  try {
    comoRs(); eq((await pedir(preparar, { campanaId: ct })).paso, "disputar"); eq(T.cuerpo.signer, PLAT);
  } finally { T.escrow.roles.platformAddress = RS; }
});
await check("confirmar: índice incorrecto no se envía", async () => {
  comoGrupo(); T.enviados.length = 0;
  eq((await pedir(confirmar, { campanaId: ct, paso: "disputar", xdr: disputa(kpGrupo, 1) })).status, 409);
  eq(T.enviados.length, 0);
});
await check("confirmar: disputa correcta se registra; repetirla no reenvía", async () => {
  comoGrupo(); T.enviados.length = 0; T.proximaSalida = [];
  const x = disputa(kpGrupo, 0);
  eq((await pedir(confirmar, { campanaId: ct, paso: "disputar", xdr: x })).status, 200);
  eq((await pedir(confirmar, { campanaId: ct, paso: "disputar", xdr: x })).yaHecho, true);
  eq(T.enviados.length, 1);
});
await check("confirmar: monto, destino, firmante y contrato incorrectos no se envían", async () => {
  comoRs(); T.enviados.length = 0;
  for (const [x, status] of [[resolver(0, 400000000n), 409], [resolver(0, 600000000n), 409], [resolver(0, 500000000n, OTRA), 400], [resolver(0, 500000000n, RS, { contrato: OTRO_C }), 400]]) {
    eq((await pedir(confirmar, { campanaId: ct, paso: "resolver", xdr: x })).status, status);
  }
  eq(T.enviados.length, 0);
});
await check("resolver: monto = min(hito, saldo); guarda lo que salió del escrow una sola vez", async () => {
  comoRs(); eq((await pedir(preparar, { campanaId: ct })).paso, "resolver");
  eq(JSON.stringify(T.cuerpo.distributions), JSON.stringify([{ address: RS, amount: 50 }]));
  T.proximaSalida = salida(50, "49.8500000", "0.1500000");
  const x = resolver(0, 500000000n);
  eq((await pedir(confirmar, { campanaId: ct, paso: "resolver", xdr: x })).status, 200);
  T.saldo = 100000000n;
  eq((await pedir(confirmar, { campanaId: ct, paso: "resolver", xdr: x })).yaHecho, true);
  const f = (await pg.query("SELECT monto, hito_index FROM transferencia_fondo WHERE campana_id=$1", [ct])).rows;
  eq(f.length, 1); eq(Number(f[0].monto), 50);
});
await check("indexador atrasado: sigue con el hito 2 por el saldo restante", async () => {
  comoGrupo(); eq((await pedir(preparar, { campanaId: ct })).paso, "disputar"); eq(T.cuerpo.milestoneIndex, "1");
});
await check("sincroniza un traslado enviado que no se guardó", async () => {
  const hash = "c".repeat(64);
  await C.registrarIntento(db, ct, { paso: "resolver", indice: 1, destino: RS, hash, usuarioId: rs });
  T.txs.set(hash, salida(10, "9.9700000", "0.0300000"));
  T.saldo = 0n; comoRs();
  eq((await pedir(preparar, { campanaId: ct })).nada, true);
  eq(Number((await uno("SELECT monto FROM transferencia_fondo WHERE tx_hash=$1", [hash])).monto), 10);
});
await check("sobrante: todo resuelto y entra un aporte tardío, se retira al Fondo", async () => {
  T.saldo = 70000000n; comoRs();
  eq((await pedir(preparar, { campanaId: ct })).paso, "retirar");
  eq(JSON.stringify(T.cuerpo.distributions), JSON.stringify([{ address: RS, amount: 7 }]));
  T.proximaSalida = salida(7, "6.9790000", "0.0210000");
  eq((await pedir(confirmar, { campanaId: ct, paso: "retirar", xdr: retiro(70000000n) })).status, 200);
});

// ---------- proveedor y wallets de entorno ----------
await check("preparar: rechaza el XDR del proveedor que no corresponde al paso", async () => {
  T.saldo = 70000000n; comoRs();
  const otro = (ruta, c) => sinFirmar(ruta, { ...c, distributions: [{ address: OTRA, amount: 7 }] });
  const menos = (ruta, c) => sinFirmar(ruta, { ...c, distributions: [{ address: RS, amount: 1 }] });
  try {
    for (const f of [otro, menos]) { T.alterar = f; const r = await pedir(preparar, { campanaId: ct }); eq(r.status, 502); eq(r.xdr, undefined); }
  } finally { T.alterar = null; }
});
await check("wallet de entorno igual a la del grupo se rechaza", async () => {
  await falla(() => C.walletOpcional("RENOVA_WALLET_DISPUTAS", GRUPO, GRUPO), /grupo/);
  process.env.RENOVA_WALLET_FONDO = GRUPO;
  try { comoRs(); const r = await pedir(preparar, { campanaId: ct }); eq(r.status, 409); if (!/grupo/.test(r.error)) throw new Error(r.error); }
  finally { delete process.env.RENOVA_WALLET_FONDO; }
});

// ---------- donación no enviada tras cancelar ----------
const kpDon = Keypair.random(), DON = kpDon.publicKey();
const udon = await usuario(DON, "donador");
const don2 = (await uno("INSERT INTO donador (usuario_id,nombre_o_razon_social,estado_verificacion) VALUES ($1,'D2','verificado') RETURNING id", [udon])).id;
const comoDonador = () => (T.u = { id: udon, rol: "donador", wallet: DON });
const fondeo = () => firmar(kpDon, "fund_escrow", [addr(DON), xdr.ScVal.scvMap([]), nativeToScVal(100000000n, { type: "i128" })]);
const donar = (campanaId, signedXdr) => pedir(aportar, { campanaId, monto: 10, signedXdr, aceptaFondoRS: true });
const aporte = async (c) => (await uno("SELECT estado, tx_hash FROM aporte WHERE campana_id=$1", [c]))?.estado;
await check("aportes/confirmar: campaña ya cancelada, no se envía ni se registra", async () => {
  const id = await camp("publicada", FUTURO, ESC);
  await C.cancelarCampana(db, id, rs, "detenida");
  comoDonador(); T.enviados.length = 0;
  eq((await donar(id, fondeo())).status, 409); eq(T.enviados.length, 0); eq(await aporte(id), undefined);
});
await check("aportes/confirmar: cancelada entre la reserva y el envío, no se envía y queda fallido", async () => {
  const id = await camp("publicada", FUTURO, ESC);
  comoDonador(); T.enviados.length = 0;
  T.antes = () => C.cancelarCampana(db, id, rs, "detenida");
  const r = await donar(id, fondeo());
  eq(r.status, 409); eq(T.enviados.length, 0); eq(await aporte(id), "fallido");
});
await check("aportes/confirmar: reintento de un pendiente en campaña cancelada no reenvía ni lo da por fallido", async () => {
  const id = await camp("publicada", FUTURO, ESC);
  const x = fondeo(), hash = Buffer.from(TransactionBuilder.fromXDR(x, Networks.TESTNET).hash()).toString("hex");
  await D.reservarAporte(db, { campanaId: id, donadorId: don2, monto: 10, txHash: hash, anonimo: false });
  await C.cancelarCampana(db, id, rs, "detenida");
  comoDonador(); T.enviados.length = 0;
  eq((await donar(id, x)).status, 409); eq(T.enviados.length, 0); eq(await aporte(id), "pendiente");
});

// ---------- intentos de liberación y traslado ----------
const liberacion = async () => {
  const c = await camp("en_ejecucion", FUTURO, ESC);
  return { c, h: await hito(c, 1, "aprobado") };
};
const xdrLiberar = () => firmar(kpRs, "release_milestone_funds", [addr(RS), u32(0)]);
const hashDe = (x) => Buffer.from(TransactionBuilder.fromXDR(x, Networks.TESTNET).hash()).toString("hex");
const hitoEstado = async (h) => (await uno("SELECT estado FROM hito WHERE id=$1", [h])).estado;
const trasladoDe = (c) => ({ id: c, estado: "cancelada", escrowId: ESC, grupoUsuarioId: ug });
const { sincronizarTraslados } = await cargar("lib/trustless/traslado.ts");
await check("liberar/confirmar: guarda el intento antes de enviar y registra la liberación", async () => {
  const { c, h } = await liberacion();
  for (const [a, t] of [["completar_hito", "T1"], ["aprobar_hito_escrow", "T2"]]) {
    await L.registrarPaso(db, h, a === "completar_hito" ? L.ACCION_COMPLETAR : L.ACCION_APROBAR, t, rs);
  }
  comoRs(); T.proximaSalida = []; T.enviados.length = 0;
  let alEnviar;
  const x = xdrLiberar(), original = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith("/helper/send-transaction")) alEnviar = (await L.intentosLiberacion(db, c)).map((i) => i.hash);
    return original(url, init);
  };
  try { eq((await pedir(liberar, { hitoId: h, paso: "liberar", xdr: x })).status, 200); } finally { globalThis.fetch = original; }
  eq(JSON.stringify(alEnviar), JSON.stringify([hashDe(x)])); eq(await hitoEstado(h), "liberado");
  eq((await L.intentosLiberacion(db, c)).length, 0);
});
await check("registrarIntentoLiberacion: idempotente; exige hito aprobado y campaña no cancelada", async () => {
  const { c, h } = await liberacion();
  eq(await L.registrarIntentoLiberacion(db, h, "h1", rs), true);
  eq(await L.registrarIntentoLiberacion(db, h, "h1", rs), false);
  await C.cancelarCampana(db, c, rs, "detenida");
  await falla(() => L.registrarIntentoLiberacion(db, h, "h2", rs), /cancelada/);
});
await check("sincronizar: registra la liberación enviada que no se guardó", async () => {
  const { c, h } = await liberacion();
  const hash = "d".repeat(64);
  await L.registrarIntentoLiberacion(db, h, hash, rs);
  await C.cancelarCampana(db, c, rs, "detenida");
  T.txs.set(hash, []);
  await sincronizarTraslados(trasladoDe(c));
  eq(await hitoEstado(h), "liberado"); eq(await estadoDe(c), "cancelada");
});
await check("liberar/confirmar (cancelada): solo registra lo que ya está en la red; nunca envía", async () => {
  const { c, h } = await liberacion();
  await C.cancelarCampana(db, c, rs, "detenida");
  comoRs(); T.enviados.length = 0;
  const x = xdrLiberar();
  eq((await pedir(liberar, { hitoId: h, paso: "liberar", xdr: x })).status, 409);
  eq(await hitoEstado(h), "aprobado");
  T.txs.set(hashDe(x), []);
  eq((await pedir(liberar, { hitoId: h, paso: "liberar", xdr: x })).status, 200);
  eq(await hitoEstado(h), "liberado"); eq(await estadoDe(c), "cancelada"); eq(T.enviados.length, 0);
});
const meter = (entidad, id, accion, min) => pg.query(
  "INSERT INTO auditoria (usuario_id,accion,entidad,entidad_id,fecha) VALUES ($1,$2,$3,$4, now() - make_interval(mins => $5::int))", [rs, accion, entidad, id, min]);
await check("intentos: un no encontrado vence a los 15 min; el reciente sigue pendiente", async () => {
  const { c, h } = await liberacion();
  await C.cancelarCampana(db, c, rs, "detenida");
  const [lv, ln, tv, tn] = ["1", "2", "3", "4"].map((n) => n.repeat(64));
  await meter("hito", h, `intento_liberar:${lv}`, 16);
  await meter("hito", h, `intento_liberar:${ln}`, 14);
  await meter("campana", c, `intento_traslado:disputar:0:-:${tv}`, 16);
  await meter("campana", c, `intento_traslado:resolver:0:${RS}:${tn}`, 14);
  await sincronizarTraslados(trasladoDe(c));
  eq((await L.intentosLiberacion(db, c)).map((i) => i.hash).join(), ln);
  eq((await C.intentosPendientes(db, c)).map((i) => i.hash).join(), tn);
  eq(await hitoEstado(h), "aprobado");
});
await check("soloRevisar: sincroniza sin preparar ni exigir firmante", async () => {
  const { c, h } = await liberacion();
  const hash = "e".repeat(64);
  await L.registrarIntentoLiberacion(db, h, hash, rs);
  await C.cancelarCampana(db, c, rs, "detenida");
  T.txs.set(hash, []); comoGrupo(); T.llamadas.length = 0;
  const r = await pedir(preparar, { campanaId: c, soloRevisar: true });
  eq(r.status, 200); eq(r.nada, true); eq(r.xdr, undefined); eq(await hitoEstado(h), "liberado");
  if (T.llamadas.some((l) => l.includes("escrow") || l === "rpc")) throw new Error(T.llamadas.join());
});

// ---------- datos reales de testnet (scripts/fixture-cancelacion.json) ----------
// Generado por `experimento-cancelacion.mjs` (CASES=app): XDR y respuestas reales, sin claves. El token es uno
// desechable: en las respuestas de Horizon solo se sustituye el activo por el USDC que filtra la app.
const F = JSON.parse(readFileSync(new URL("./fixture-cancelacion.json", import.meta.url), "utf8"));
const { salidaDeContrato } = await cargar("lib/trustless/transferencia.ts");
const { leerSalidaEscrow } = await cargar("lib/trustless/horizon.ts");
const PASO = { "dispute-milestone": "disputar", "resolve-milestone-dispute": "resolver", "withdraw-remaining-funds": "retirar" };
const reales = F.pasos.map((p) => ({
  ...p,
  paso: PASO[p.endpoint.split("/").pop()],
  indice: p.cuerpo.milestoneIndex === undefined ? null : Number(p.cuerpo.milestoneIndex),
  stroops: p.cuerpo.distributions ? BigInt(Math.round(p.cuerpo.distributions[0].amount * 1e7)) : null,
}));
const conUsdc = (v) => JSON.parse(JSON.stringify(v), (k, x) => (k === "asset_code" ? USDC.asset_code : k === "asset_issuer" ? USDC.asset_issuer : x));
const cambios = (p) => conUsdc(p.operaciones._embedded.records.flatMap((r) => r.asset_balance_changes ?? []));
const txDe = (x) => TransactionBuilder.fromXDR(x, Networks.TESTNET);
// Mismo XDR con un argumento cambiado, conservando la firma original.
function alterar(p, pos, valor) {
  const tx = txDe(p.xdrFirmado);
  const inv = tx.operations[0].func.invokeContract;
  const args = [...inv.args];
  args[pos] = valor;
  const otra = new TransactionBuilder(new Account(tx.source, String(BigInt(tx.sequence) - 1n)), { fee: tx.fee, networkPassphrase: Networks.TESTNET, timebounds: tx.timeBounds })
    .addOperation(new Contract(F.contractId).call(String(inv.functionName), ...args)).build();
  otra.signatures.push(...tx.signatures);
  return otra.toXDR();
}
// Los XDR reales vencen a los pocos minutos: se valida con el reloj puesto en ese momento.
async function enSuMomento(p, fn) {
  const Real = Date, t = (Number(txDe(p.xdrSinFirmar).timeBounds.maxTime) - 30) * 1000;
  globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return t; } };
  try { return await fn(); } finally { globalThis.Date = Real; }
}
const validar = (p, x, o = {}) => X.validarXdrTraslado(x, {
  paso: p.paso, fuente: p.firmante, escrowId: F.contractId, destino: F.wallets.rs, sinVigencia: true, ...o,
});

await check("real: el validador acepta cada XDR sin firmar y firmado, con su índice y monto", async () => {
  eq(reales.map((p) => p.paso).join(), "disputar,resolver,disputar,resolver,retirar");
  for (const p of reales) {
    for (const [x, o] of [[p.xdrSinFirmar, { sinFirma: true }], [p.xdrFirmado, {}]]) {
      const r = await enSuMomento(p, () => validar(p, x, { ...o, sinVigencia: false }));
      eq(r.indice, p.indice, p.paso); eq(r.montoStroops, p.stroops, p.paso); eq(r.hash, p.hash, p.paso);
    }
  }
});
await check("real: otro destino, monto, índice o firmante no pasan", async () => {
  for (const p of reales) {
    await falla(() => validar(p, p.xdrSinFirmar), /firmada/);
    await falla(() => validar(p, p.xdrFirmado, { fuente: OTRA }), /wallet/);
    await falla(() => validar(p, p.xdrFirmado, { escrowId: OTRO_C }), /escrow/);
    const posFirmante = p.paso === "disputar" ? 1 : 0;
    await falla(() => validar(p, alterar(p, posFirmante, addr(OTRA)), { sinFirma: true }), /operaciones/);
    const cambiados = [];
    if (p.indice !== null) cambiados.push(alterar(p, p.paso === "disputar" ? 0 : 1, u32(p.indice + 1)));
    if (p.stroops !== null) {
      const pos = p.paso === "resolver" ? 3 : 2;
      cambiados.push(alterar(p, pos, mapa([[F.wallets.rs, p.stroops + 1n]])));
      await falla(() => validar(p, alterar(p, pos, mapa([[OTRA, p.stroops]])), { sinFirma: true }), /Fondo/);
      await falla(() => validar(p, p.xdrFirmado, { destino: OTRA }), /Fondo/);
    }
    for (const x of cambiados) {
      // La firma ya no corresponde; y sin mirar la firma, se lee el valor cambiado (la ruta lo compara).
      await falla(() => validar(p, x), /firmada/);
      const r = validar(p, x, { sinFirma: true });
      if (r.indice === p.indice && r.montoStroops === p.stroops) throw new Error("no se detectó el cambio");
    }
  }
});
await check("real: rutas preparar y confirmar recorren los cinco pasos y rechazan estado distinto", async () => {
  const id = await camp("en_ejecucion", FUTURO, F.contractId);
  await C.cancelarCampana(db, id, rs, "detenida");
  const e = F.getEscrow[0];
  const hitos = e.milestones.map((m) => ({ ...m, flags: {} }));
  let saldo = reales.reduce((t, p) => t + (p.stroops ?? 0n), 0n);
  for (const p of reales) {
    // Con plataforma aparte firma ella la disputa; si no, el grupo (como en cada XDR capturado).
    const platformAddress = p.firmante === F.wallets.plat ? F.wallets.plat : F.wallets.rs;
    T.escrow = { ...e, roles: { ...e.roles, platformAddress }, milestones: hitos };
    T.saldo = saldo;
    T.u = p.firmante === F.wallets.grupo ? { id: ug, rol: "grupo", wallet: p.firmante } : { id: rs, rol: "rs", wallet: p.firmante };
    T.enviados.length = 0;
    await enSuMomento(p, async () => {
      T.alterar = () => p.xdrSinFirmar;
      try {
        const r = await pedir(preparar, { campanaId: id });
        eq(r.xdr, p.xdrSinFirmar, r.error);
        const plano = (c) => JSON.stringify(Object.entries(c).sort(([a], [b]) => a.localeCompare(b)));
        eq(plano(T.cuerpo), plano(p.cuerpo), "cuerpo");
      } finally { T.alterar = null; }
      const cuerpo = { campanaId: id, paso: p.paso, xdr: p.xdrFirmado };
      // Estado distinto en la red (saldo menor, o el hito ya cerrado): no se envía.
      if (p.stroops !== null) T.saldo = p.stroops - 1n;
      else hitos[p.indice].flags.released = true;
      eq((await pedir(confirmar, cuerpo)).status, 409, "estado distinto");
      eq(T.enviados.length, 0);
      T.saldo = saldo;
      if (p.stroops === null) hitos[p.indice].flags.released = false;
      T.proximaSalida = cambios(p);
      const r = await pedir(confirmar, cuerpo);
      eq(r.status, 200, r.error); eq(r.hash, p.hash);
    });
    if (p.paso === "disputar") hitos[p.indice].flags.disputed = true;
    else {
      saldo -= p.stroops;
      if (p.paso === "resolver") hitos[p.indice].flags.resolved = true;
    }
  }
  const t = (await pg.query("SELECT monto FROM transferencia_fondo WHERE campana_id=$1", [id])).rows.map((f) => Math.round(Number(f.monto) * 1e7));
  eq(t.sort((a, b) => a - b).join(), "50,100,200");
});
await check("real: salidaDeContrato y leerSalidaEscrow leen las respuestas de Horizon", async () => {
  const original = globalThis.fetch;
  for (const p of reales) {
    const ops = conUsdc(p.operaciones._embedded.records);
    const s = salidaDeContrato(ops, F.contractId, F.wallets.rs);
    eq(s?.salidoStroops ?? null, p.stroops, p.paso); eq(s?.recibidoStroops ?? null, p.stroops, p.paso);
    eq(salidaDeContrato(ops, F.contractId, OTRA), null);
    if (p.stroops === null) continue;
    // Sin sustituir el activo, la app no cuenta un token que no sea su USDC.
    eq(salidaDeContrato(p.operaciones._embedded.records, F.contractId, F.wallets.rs), null);
    globalThis.fetch = async (url) => json(String(url).includes("/operations") ? conUsdc(p.operaciones) : p.transaccion);
    try { eq(await leerSalidaEscrow(p.hash, F.contractId, F.wallets.rs, 1), p.stroops, p.paso); } finally { globalThis.fetch = original; }
  }
});

let fallos = 0;
for (const [ok, n] of res) { console.log(`${ok ? "OK  " : "FAIL"} ${n}`); if (!ok) fallos++; }
console.log(`\n${res.length - fallos}/${res.length} pruebas OK`);
process.exit(fallos ? 1 : 0);
