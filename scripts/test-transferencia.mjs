// Pruebas puras de la comparación de la transferencia on-chain contra el aporte (sin red).
import { compararTransferencia, decimalAStroops } from "../src/lib/trustless/transferencia.ts";

const E = { donante: "GDONANTE", contrato: "CCONTRATO", montoStroops: 125_0000000n };
const USDC = { type: "transfer", from: E.donante, to: E.contrato, amount: "125.0000000", asset_code: "USDC", asset_issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" };
const op = (...c) => ({ type: "invoke_host_function", asset_balance_changes: c });

const res = [];
const check = (n, obtenido, esperado) => res.push([obtenido === esperado, obtenido === esperado ? n : `${n} -> esperado ${esperado}, obtenido ${obtenido}`]);
const cmp = (ops) => compararTransferencia(ops, E);
const mal = (n, cambio) => check(n, cmp([op({ ...USDC, ...cambio })]), "monto_distinto");

check("transferencia exacta coincide", cmp([op(USDC)]), "coincide");
check("ignora transferencias de otras cuentas", cmp([op(USDC, { ...USDC, from: "GOTRO" })]), "coincide");
mal("otro activo", { asset_code: "EURC" });
mal("otro emisor", { asset_issuer: "GOTROEMISOR" });
mal("otro destino", { to: "COTRO" });
mal("monto menor (1 stroop)", { amount: "0.0000001" });
mal("monto mayor por 1 stroop", { amount: "125.0000001" });
mal("monto ilegible", { amount: "125,0" });
mal("tipo que no es transfer", { type: "mint" });
mal("sale de otra cuenta", { from: "GOTRO" });
check("dos transferencias en una operación", cmp([op(USDC, USDC)]), "monto_distinto");
check("dos transferencias en operaciones distintas", cmp([op(USDC), op({ ...USDC, to: "COTRO" })]), "monto_distinto");
check("sin transferencias", cmp([op()]), "monto_distinto");
check("sin operaciones", cmp([]), "monto_distinto");
check("operaciones sin asset_balance_changes o nulas", cmp([null, {}, op(null)]), "monto_distinto");
check("decimalAStroops exacto", decimalAStroops("62.5"), 62_5000000n);
check("decimalAStroops rechaza 8 decimales", decimalAStroops("1.00000001"), null);
check("decimalAStroops rechaza números", decimalAStroops(1), null);

let fallos = 0;
for (const [ok, n] of res) { console.log(`${ok ? "OK  " : "FAIL"} ${n}`); if (!ok) fallos++; }
console.log(`\n${res.length - fallos}/${res.length} pruebas OK`);
process.exit(fallos ? 1 : 0);
