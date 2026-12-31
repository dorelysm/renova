// "Auditar en la red" (#95): comparación entre la base y lo leído de Stellar (sin red).
import { compararAuditoria, hashesAConsultar, sumarEfectos, USDC_CODIGO, USDC_EMISOR } from "../src/lib/dominio/auditoria.ts";
import { estimarComision, tieneEscrowReal, usdcExacto } from "../src/lib/comision.ts";

const resultados = [];
async function check(n, fn) { try { await fn(); resultados.push([true, n]); } catch (e) { resultados.push([false, `${n} -> ${e.message}`]); } }
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: esperado ${b}, obtenido ${a}`); };
const H1 = "a".repeat(64), H2 = "b".repeat(64), H3 = "c".repeat(64);
const ESC = "C" + "A".repeat(55);
const base = (o = {}) => ({
  escrowId: ESC, moneda: "USDC", recibido: 3, liberado: 1,
  aportes: [{ monto: 2, txHash: H1 }, { monto: 1, txHash: H2 }],
  hitos: [{ orden: 1, estado: "liberado", monto: 1, releaseTxHash: H3 }, { orden: 2, estado: "pendiente", monto: 2, releaseTxHash: null }],
  ...o,
});
const ok = (acreditado, debitado = 0) => ({ exitosa: true, acreditado, debitado });
const porConcepto = (a, c) => a.filas.find((f) => f.concepto.startsWith(c));

await check("todo coincide: aportes, liberación y saldo", async () => {
  const a = compararAuditoria(base(), { txs: { [H1]: ok(2), [H2]: ok(1), [H3]: ok(0, 1) }, saldoEscrow: 2 });
  eq(a.resumen.coinciden, 4, "coinciden"); eq(a.resumen.difieren, 0, "difieren");
});
await check("un monto distinto en la red se marca como no coincide", async () => {
  const a = compararAuditoria(base(), { txs: { [H1]: ok(1.5), [H2]: ok(1), [H3]: ok(0, 1) }, saldoEscrow: 2 });
  eq(porConcepto(a, "Aporte 1").estado, "difiere", "aporte 1"); eq(porConcepto(a, "Aporte 2").estado, "coincide", "aporte 2");
});
await check("transacción inexistente: no está en la red", async () => {
  const a = compararAuditoria(base(), { txs: { [H1]: null, [H2]: ok(1), [H3]: ok(0, 1) }, saldoEscrow: 2 });
  eq(porConcepto(a, "Aporte 1").estado, "no_encontrada", "estado"); eq(a.resumen.difieren, 1, "difieren");
});
await check("transacción fallida en la red no cuenta como coincidencia", async () => {
  const a = compararAuditoria(base(), { txs: { [H1]: { exitosa: false, acreditado: 0, debitado: 0 }, [H2]: ok(1), [H3]: ok(0, 1) }, saldoEscrow: 2 });
  eq(porConcepto(a, "Aporte 1").estado, "difiere", "estado");
});
await check("si no se pudo consultar, es «sin dato» y no un error de datos", async () => {
  const a = compararAuditoria(base(), { txs: { [H1]: "desconocido", [H2]: ok(1), [H3]: ok(0, 1) }, saldoEscrow: null });
  eq(porConcepto(a, "Aporte 1").estado, "sin_dato", "aporte"); eq(porConcepto(a, "Saldo").estado, "sin_dato", "saldo");
  eq(a.resumen.difieren, 0, "difieren");
});
await check("saldo del escrow distinto al esperado no coincide", async () => {
  const a = compararAuditoria(base(), { txs: { [H1]: ok(2), [H2]: ok(1), [H3]: ok(0, 1) }, saldoEscrow: 1.5 });
  eq(porConcepto(a, "Saldo").estado, "difiere", "saldo");
});
await check("datos simulados de la demo se rotulan y no se consultan", async () => {
  const e = base({ escrowId: "SIMULADO-ESCROW", aportes: [{ monto: 2, txHash: "SIMULADO-TX-1" }], hitos: [] });
  eq(hashesAConsultar(e).length, 0, "hashes");
  const a = compararAuditoria(e, { txs: {}, saldoEscrow: null });
  eq(a.resumen.simulados, 2, "simulados"); eq(a.resumen.difieren, 0, "difieren");
});
await check("hitos en COP no se comparan en USDC", async () => {
  const a = compararAuditoria(base({ moneda: "COP", liberado: null }), { txs: { [H1]: ok(2), [H2]: ok(1), [H3]: ok(0, 1) }, saldoEscrow: 2 });
  eq(porConcepto(a, "Liberación").estado, "sin_dato", "liberación"); eq(a.filas.some((f) => f.concepto.startsWith("Saldo")), false, "saldo");
});
await check("solo se consultan hashes reales y sin repetir", async () => {
  const hs = hashesAConsultar(base({ aportes: [{ monto: 1, txHash: H1 }, { monto: 1, txHash: H1 }, { monto: 1, txHash: "no-es-hash" }] }));
  eq(hs.length, 2, "cantidad");
});

// Los 4 efectos reales de la liberación 237515b1… en testnet (montos como texto, como los da Horizon).
const ESCROW_REAL = "CBI5I5B6L2NBZ5OIO4IKXTWNVWORK5M55VPC2DCAXX2G5SUO5GJYO5F3";
const RS = "GATMWFSVBMAATLCYEIRMKRZ4BVATAQOCAYWP5MTV3CJ2FFWOXIUTW3A2";
const GRUPO = "GA65M3O2BTOUJFBYEEHTEWOVTMZTIPFUE7BNXBWDO5J53E27NVOOIQVE";
const usdcEf = (type, account, amount, extra = {}) => ({ type, account, amount, asset_code: USDC_CODIGO, asset_issuer: USDC_EMISOR, ...extra });
const EFECTOS = [
  usdcEf("contract_debited", RS, "0.0600000", { contract: ESCROW_REAL }),
  usdcEf("account_credited", "GA6KH5VWPCHBOEF63X57SPX6T4H366YFFKKGCVDBTXT2N7JVL6PJCK7G", "0.0600000"),
  usdcEf("contract_debited", RS, "19.9400000", { contract: ESCROW_REAL }),
  usdcEf("account_credited", GRUPO, "19.9400000"),
];
const liberacion = (efectos, o = {}, wallet = GRUPO) => {
  const e = base({ aportes: [], liberado: 20, hitos: [{ orden: 1, estado: "liberado", monto: 20, releaseTxHash: H3 }], ...o });
  return compararAuditoria(e, { txs: { [H3]: { exitosa: true, ...sumarEfectos(efectos, ESCROW_REAL, wallet) } }, saldoEscrow: null });
};
const sinNeto = (a) => { const f = porConcepto(a, "Liberación"); eq(f.recibioGrupo, undefined, "recibió"); eq(f.comision, undefined, "comisión"); };

await check("liberación real: 20 = 19,94 al grupo + 0,06 de comisión, sin exponer la wallet", async () => {
  const a = liberacion(EFECTOS);
  const f = porConcepto(a, "Liberación");
  eq(f.estado, "coincide", "estado"); eq(f.recibioGrupo, 19.94, "recibió"); eq(f.comision, 0.06, "comisión");
  eq(JSON.stringify(a).includes(GRUPO), false, "wallet en la respuesta");
});
await check("sin abono a la wallet del grupo (falta, es otra o es 0) no se muestra neto ni comisión", async () => {
  sinNeto(liberacion(EFECTOS.slice(0, 3)));
  sinNeto(liberacion(EFECTOS, {}, "G" + "B".repeat(55)));
  sinNeto(liberacion(EFECTOS, {}, null));
  sinNeto(liberacion([...EFECTOS.slice(0, 3), usdcEf("account_credited", GRUPO, "0.0000000")]));
});
await check("un abono en otro activo o de otro emisor no cuenta", async () => {
  sinNeto(liberacion([...EFECTOS.slice(0, 3), { ...EFECTOS[3], asset_code: "EURC" }]));
  sinNeto(liberacion([...EFECTOS.slice(0, 3), { ...EFECTOS[3], asset_issuer: "G" + "C".repeat(55) }]));
});
await check("liberación fallida, simulada o sin consultar: ni neto ni comisión", async () => {
  const e = base({ aportes: [], hitos: [{ orden: 1, estado: "liberado", monto: 20, releaseTxHash: H3 }] });
  sinNeto(compararAuditoria(e, { txs: { [H3]: { exitosa: false, acreditado: 0, debitado: 0 } }, saldoEscrow: null }));
  sinNeto(compararAuditoria(e, { txs: { [H3]: "desconocido" }, saldoEscrow: null }));
  sinNeto(liberacion(EFECTOS, { hitos: [{ orden: 1, estado: "liberado", monto: 20, releaseTxHash: "SIMULADO-TX-9" }] }));
});
await check("campaña en COP: se muestra el neto aunque la fila quede sin dato", async () => {
  const f = porConcepto(liberacion(EFECTOS, { moneda: "COP", liberado: null }), "Liberación");
  eq(f.estado, "sin_dato", "estado"); eq(f.recibioGrupo, 19.94, "recibió"); eq(f.comision, 0.06, "comisión");
});
await check("estimación de la comisión sin truncar y oculta en escrows simulados", async () => {
  const { comision, neto } = estimarComision(15);
  eq(usdcExacto(comision), "0,045 USDC", "comisión"); eq(usdcExacto(neto), "14,955 USDC", "neto");
  eq(estimarComision(20).neto, 19.94, "neto de 20");
  eq(tieneEscrowReal("SIMULADO-ESCROW"), false, "simulado"); eq(tieneEscrowReal(null), false, "sin escrow"); eq(tieneEscrowReal(ESCROW_REAL), true, "real");
});

for (const [ok2, n] of resultados) console.log(`${ok2 ? "OK  " : "FALLA"} ${n}`);
const fallas = resultados.filter(([o]) => !o).length;
console.log(`\n${resultados.length - fallas}/${resultados.length} pruebas pasaron`);
process.exit(fallas ? 1 : 0);
