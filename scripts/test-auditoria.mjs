// "Auditar en la red" (#95): comparación entre la base y lo leído de Stellar (sin red).
import { compararAuditoria, hashesAConsultar } from "../src/lib/dominio/auditoria.ts";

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

for (const [ok2, n] of resultados) console.log(`${ok2 ? "OK  " : "FALLA"} ${n}`);
const fallas = resultados.filter(([o]) => !o).length;
console.log(`\n${resultados.length - fallas}/${resultados.length} pruebas pasaron`);
process.exit(fallas ? 1 : 0);
