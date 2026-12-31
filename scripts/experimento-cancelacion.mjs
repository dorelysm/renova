// Experimento en vivo (testnet): cancelación de escrows multi-release en la API dev
// de Trustless Work. Cuentas y token desechables. Nunca imprime la llave ni secretos.
// Lee TRUSTLESS_API_URL / TRUSTLESS_API_KEY solo de process.env. Uso (Git Bash):
//   docker compose exec -T -e CASES=0 app node --input-type=module < scripts/experimento-cancelacion.mjs
// Casos: 0 (control: libera un hito), 12, 3, 5, 6, 7, 89.
// CASES=app genera los datos públicos de scripts/fixture-cancelacion.json (línea "FIXTURE ...").
import {
  Keypair, Horizon, TransactionBuilder, Operation, Asset, Networks, Contract, Address, rpc, scValToNative,
} from "@stellar/stellar-sdk";

const URL_API = (process.env.TRUSTLESS_API_URL || "").replace(/\/+$/, "");
const KEY = process.env.TRUSTLESS_API_KEY || "";
if (!URL_API || !KEY) throw new Error("Faltan TRUSTLESS_API_URL / TRUSTLESS_API_KEY en el entorno");
const parsed = new URL(URL_API);
if (parsed.protocol !== "https:" || parsed.hostname !== "dev.api.trustlesswork.com")
  throw new Error("Solo se permite la API dev (testnet) de Trustless Work");

const PASS = Networks.TESTNET;
const HORIZON = "https://horizon-testnet.stellar.org";
const horizon = new Horizon.Server(HORIZON);
const soroban = new rpc.Server("https://soroban-testnet.stellar.org");
const SYMBOL = "RNVT";
const names = new Map();
// La comisión del protocolo (0,3 %) va a una cuenta sin trustline de nuestro token y hace
// fallar release/resolve/withdraw ("Escrow not found" = error #13 del SAC: falta trustline).
// Con montos de pocos cientos de stroops la comisión se redondea a 0. SCALE=1 lo reproduce.
const SCALE = Number(process.env.SCALE || "0.000001");
const S = (x) => Number((x * SCALE).toFixed(7));
const U = (x) => Number((Number(x) / SCALE).toFixed(2));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const redact = (s) => {
  let t = String(s).split(KEY).join("[REDACTED]");
  for (const [address, name] of names) t = t.split(address).join(name);
  return t;
};
const json = (v) => JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x));
const log = (...a) => console.log(redact(a.map((x) => (typeof x === "string" ? x : json(x))).join(" ")));

let lastCall = 0;
async function api(method, path, body) {
  await sleep(Math.max(0, lastCall + 1300 - Date.now()));
  lastCall = Date.now();
  const res = await fetch(URL_API + path, {
    method,
    headers: { "Content-Type": "application/json", "x-api-key": KEY },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const t = await res.text();
  let d;
  try { d = JSON.parse(t); } catch { d = t; }
  return { status: res.status, data: d };
}
const why = (r) => `${r.status} ${String(r.data?.message ?? json(r.data)).replace(/\s+/g, " ").slice(0, 260)}`;

// ---------- Cuentas y token ----------
async function friendbot(kp) {
  const r = await fetch(`https://friendbot.stellar.org/?addr=${kp.publicKey()}`);
  if (!r.ok) throw new Error("friendbot " + r.status);
}
async function classic(kp, ops) {
  const acc = await horizon.loadAccount(kp.publicKey());
  const b = new TransactionBuilder(acc, { fee: "10000", networkPassphrase: PASS });
  for (const op of ops) b.addOperation(op);
  const tx = b.setTimeout(90).build();
  tx.sign(kp);
  await horizon.submitTransaction(tx);
}
async function confirm(hash) {
  for (let i = 0; i < 30; i++) {
    const r = await soroban.getTransaction(hash);
    if (r.status !== "NOT_FOUND") return r.status;
    await sleep(1500);
  }
  return "NOT_FOUND";
}

let W, asset, sac, issuer;
async function setup() {
  issuer = Keypair.random();
  names.set(issuer.publicKey(), "ISSUER");
  W = {};
  for (const n of ["rs", "grupo", "plat", "tercero", "donante"]) {
    W[n] = Keypair.random();
    names.set(W[n].publicKey(), n.toUpperCase());
  }
  await Promise.all([issuer, ...Object.values(W)].map(friendbot));
  asset = new Asset(SYMBOL, issuer.publicKey());
  await Promise.all(Object.values(W).map((kp) => classic(kp, [Operation.changeTrust({ asset })])));
  await classic(issuer, ["rs", "donante"].map((n) =>
    Operation.payment({ destination: W[n].publicKey(), asset, amount: "1000" })));
  const acc = await soroban.getAccount(issuer.publicKey());
  let tx = new TransactionBuilder(acc, { fee: "100000", networkPassphrase: PASS })
    .addOperation(Operation.createStellarAssetContract({ asset })).setTimeout(90).build();
  tx = await soroban.prepareTransaction(tx);
  tx.sign(issuer);
  const sent = await soroban.sendTransaction(tx);
  log("SAC deploy", await confirm(sent.hash));
  sac = asset.contractId(PASS);
  names.set(sac, "SAC");
  await usdcTrustlines();
  console.log("cuentas:", json(Object.fromEntries(Object.entries(W).map(([n, k]) => [n, k.publicKey()]))));
}

// La API exige trustline USDC en las wallets de rol aunque el escrow use otro token (sin saldo).
async function usdcTrustlines() {
  const usdc = new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");
  await Promise.all(Object.values(W).map((kp) => classic(kp, [Operation.changeTrust({ asset: usdc })])));
  log("trustlines USDC oficial añadidas (sin saldo)");
}

// ---------- Lecturas reales ----------
async function contractBalance(id) {
  const acc = await soroban.getAccount(W.rs.publicKey());
  const tx = new TransactionBuilder(acc, { fee: "100", networkPassphrase: PASS })
    .addOperation(new Contract(sac).call("balance", new Address(id).toScVal())).setTimeout(30).build();
  const sim = await soroban.simulateTransaction(tx);
  if (!sim.result) return "?";
  return U(Number(scValToNative(sim.result.retval)) / 1e7);
}
async function walletBalance(n) {
  const acc = await horizon.loadAccount(W[n].publicKey());
  return U(acc.balances.find((b) => b.asset_code === SYMBOL)?.balance ?? 0);
}
async function balances(id) {
  const out = { escrow: await contractBalance(id) };
  for (const n of Object.keys(W)) out[n] = await walletBalance(n);
  log("   saldos", out);
}
// Movimientos del token en la transacción, según Horizon.
async function moves(hash) {
  for (let i = 0; i < 8; i++) {
    const r = await fetch(`${HORIZON}/transactions/${hash}/operations`);
    if (r.ok) {
      const ops = (await r.json())._embedded.records;
      return ops.flatMap((o) => o.asset_balance_changes ?? []).map((c) => `${c.from}->${c.to}:${U(c.amount)}`);
    }
    await sleep(2000);
  }
  return ["?"];
}
async function flags(id) {
  await sleep(6000);
  const get = () => api("GET", `/helper/get-escrow-by-contract-ids?contractIds[]=${id}&validateOnChain=true`);
  let r = await get();
  if (r.status >= 500) { await sleep(20000); r = await get(); }
  const e = r.data?.[0];
  if (!e) return log("   get-escrow", why(r));
  log("   hitos", e.milestones.map((m, i) => `${i}:${U(m.amount)}:${m.status}:${Object.entries(m.flags ?? {}).filter(([, v]) => v).map(([k]) => k).join("+")}`), "balance(API)", U(e.balance));
}

// ---------- Operaciones ----------
const shown = new Set();
const capturas = [];
function describe(xdr) {
  const tx = TransactionBuilder.fromXDR(xdr, PASS);
  const f = tx.operations[0].func;
  if (f.type !== "hostFunctionTypeInvokeContract") return;
  const c = f.invokeContract;
  const fn = String(c.functionName);
  if (shown.has(fn) || !/disput|resolv|withdraw|fund/.test(fn)) return;
  shown.add(fn);
  log("   XDR", fn, "source=" + tx.source, "contract=" + Address.fromScAddress(c.contractAddress).toString(),
    "args=", c.args.map((a) => ({ type: a.type, value: scValToNative(a) })));
}
async function act(label, path, body, kp) {
  const built = await api("POST", path, body);
  if (!built.data?.unsignedTransaction) {
    log(`- ${label}: FALLA (build) ${why(built)}`);
    return false;
  }
  describe(built.data.unsignedTransaction);
  const tx = TransactionBuilder.fromXDR(built.data.unsignedTransaction, PASS);
  tx.sign(kp);
  const hash = Buffer.from(tx.hash()).toString("hex");
  const firmante = kp.publicKey();
  const sent = await api("POST", "/helper/send-transaction", { signedXdr: tx.toXDR() });
  if (sent.status >= 300) {
    log(`- ${label}: FALLA (send) ${why(sent)}`);
    return false;
  }
  const status = await confirm(hash);
  log(`- ${label}: ${status} tx=${hash}`, status === "SUCCESS" ? await moves(hash) : "");
  if (status === "SUCCESS" && /dispute|resolve|withdraw/.test(path)) {
    const leer = async (ruta) => (await fetch(`${HORIZON}/transactions/${hash}${ruta}`)).json();
    capturas.push({
      endpoint: path, cuerpo: body, firmante, hash, xdrSinFirmar: built.data.unsignedTransaction, xdrFirmado: tx.toXDR(),
      transaccion: { successful: (await leer("")).successful }, operaciones: await leer("/operations?limit=200"),
    });
  }
  return status === "SUCCESS" ? sent : false;
}

async function deploy(amounts, platform = "rs") {
  const rs = W.rs.publicKey();
  const res = await act(`deploy hitos=${amounts.join("/")} platform=${platform}`, "/deployer/multi-release", {
    signer: rs,
    engagementId: "exp-" + Date.now(),
    title: "Experimento Renova",
    description: "Prueba de cancelacion testnet",
    roles: {
      approver: rs, serviceProvider: W.grupo.publicKey(), platformAddress: W[platform].publicKey(),
      releaseSigner: rs, disputeResolver: rs,
    },
    platformFee: 0,
    milestones: amounts.map((amount, i) => ({ description: "Hito " + i, amount: S(amount), receiver: W.grupo.publicKey() })),
    trustline: { address: issuer.publicKey(), symbol: SYMBOL },
  }, W.rs);
  const id = res?.data?.contractId;
  if (!id) throw new Error("sin contractId");
  log("   contractId=" + id);
  await sleep(5000);
  return id;
}
const P = "/escrow/multi-release/";
const fund = (id, amount, who = "rs") =>
  act(`fund ${amount} (${who})`, P + "fund-escrow", { contractId: id, signer: W[who].publicKey(), amount: S(amount) }, W[who]);
const complete = (id, i) => act(`completed #${i}`, P + "change-milestone-status", {
  contractId: id, milestoneIndex: String(i), newEvidence: "https://ejemplo.org/e", newStatus: "Completed", serviceProvider: W.grupo.publicKey(),
}, W.grupo);
const approve = (id, i) => act(`approve #${i}`, P + "approve-milestone",
  { contractId: id, milestoneIndex: String(i), approver: W.rs.publicKey() }, W.rs);
const release = (id, i) => act(`release #${i}`, P + "release-milestone-funds",
  { contractId: id, milestoneIndex: String(i), releaseSigner: W.rs.publicKey() }, W.rs);
const dispute = (id, i, who) => act(`dispute #${i} por ${who}`, P + "dispute-milestone",
  { contractId: id, milestoneIndex: String(i), signer: W[who].publicKey() }, W[who]);
const dist = (d) => d.map(([n, amount]) => ({ address: W[n].publicKey(), amount: S(amount) }));
const txt = (d) => d.map(([n, a]) => `${n}:${a}`).join("+");
const resolve = (id, i, d, who = "rs") => act(`resolve #${i} [${txt(d)}] por ${who}`, P + "resolve-milestone-dispute",
  { contractId: id, disputeResolver: W[who].publicKey(), milestoneIndex: String(i), distributions: dist(d) }, W[who]);
const withdraw = (id, d, who = "rs") => act(`withdraw [${txt(d)}] por ${who}`, P + "withdraw-remaining-funds",
  { contractId: id, disputeResolver: W[who].publicKey(), distributions: dist(d) }, W[who]);

const CASES = {
  // Datos reales para las pruebas sin red del validador y de los lectores de la app.
  async app() {
    const id = await deploy([10, 20], "plat");
    await fund(id, 35);
    await dispute(id, 0, "grupo");
    await resolve(id, 0, [["rs", 10]]);
    await dispute(id, 1, "plat");
    await resolve(id, 1, [["rs", 20]]);
    await withdraw(id, [["rs", 5]]);
    await fund(id, 3, "donante"); // aporte tardío: queda saldo para leerlo en vivo
    await sleep(8000);
    const escrow = await api("GET", `/helper/get-escrow-by-contract-ids?contractIds[]=${id}&validateOnChain=true`);
    const datos = JSON.stringify({
      capturadoEn: new Date().toISOString(), contractId: id, escala: SCALE,
      token: { codigo: SYMBOL, emisor: issuer.publicKey(), sac },
      wallets: Object.fromEntries(["rs", "grupo", "plat"].map((n) => [n, W[n].publicKey()])),
      saldoFinalStroops: String(Math.round((await contractBalance(id)) * SCALE * 1e7)),
      getEscrow: escrow.data, pasos: capturas,
    });
    if (datos.includes(KEY)) throw new Error("la llave aparecería en los datos");
    console.log("FIXTURE " + datos);
  },
  async 0() {
    const id = await deploy([10]);
    await fund(id, 10);
    await complete(id, 0); await approve(id, 0); await release(id, 0);
    await flags(id);
    await balances(id);
  },
  // Casos 1, 2 y 4 (roles actuales).
  async 12() {
    const id = await deploy([10, 20]);
    await fund(id, 30);
    await dispute(id, 0, "rs");
    await dispute(id, 0, "tercero");
    await dispute(id, 0, "grupo");
    await resolve(id, 0, [["grupo", 10]], "grupo");
    await resolve(id, 0, [["rs", 10]]);
    await balances(id); await flags(id);
    await dispute(id, 1, "grupo");
    await resolve(id, 1, [["tercero", 20]]);
    await balances(id); await flags(id);
  },
  // Caso 3: platformAddress es una wallet aparte.
  async 3() {
    const id = await deploy([10, 20], "plat");
    await fund(id, 30);
    await dispute(id, 0, "rs");
    await dispute(id, 0, "plat");
    await resolve(id, 0, [["rs", 10]]);
    await dispute(id, 1, "plat");
    await resolve(id, 1, [["rs", 20]]);
    await balances(id); await flags(id);
  },
  // Caso 5: fondeo parcial.
  async 5() {
    log("# 5a saldo menor que un hito");
    let id = await deploy([10, 20, 30]);
    await fund(id, 5, "donante");
    await complete(id, 0); await approve(id, 0); await release(id, 0);
    await dispute(id, 1, "grupo");
    await resolve(id, 1, [["rs", 20]]);
    await resolve(id, 1, [["rs", 5]]);
    await balances(id); await flags(id);
    log("   sin saldo:");
    await dispute(id, 2, "grupo");
    await resolve(id, 2, [["rs", 30]]);
    await resolve(id, 2, [["rs", 0]]);
    await resolve(id, 2, []);
    await withdraw(id, [["rs", 1]]);
    await balances(id); await flags(id);
    log("# 5b saldo de 1,5 hitos");
    id = await deploy([10, 10, 10]);
    await fund(id, 5, "donante");
    await fund(id, 10, "rs");
    await complete(id, 0); await approve(id, 0); await release(id, 0);
    await dispute(id, 1, "grupo");
    await resolve(id, 1, [["rs", 10]]);
    await resolve(id, 1, [["rs", 5]]);
    await dispute(id, 2, "grupo");
    await balances(id); await flags(id);
  },
  // Caso 6: un hito liberado, uno aprobado sin liberar y uno pendiente.
  async 6() {
    const id = await deploy([10, 20, 30]);
    await fund(id, 60);
    await complete(id, 0); await approve(id, 0); await release(id, 0);
    await complete(id, 1); await approve(id, 1);
    await balances(id);
    await dispute(id, 0, "grupo");
    await dispute(id, 1, "rs");
    await dispute(id, 1, "grupo");
    await release(id, 1);
    await resolve(id, 2, [["rs", 30]]);
    await resolve(id, 1, [["rs", 20]]);
    await withdraw(id, [["rs", 30]]);
    await dispute(id, 2, "grupo");
    await resolve(id, 2, [["rs", 30]]);
    await balances(id); await flags(id);
  },
  // Caso 7: suma de las distribuciones frente al monto del hito.
  async 7() {
    const id = await deploy([10, 10, 10, 10]);
    await fund(id, 40);
    for (const i of [0, 1, 2, 3]) await dispute(id, i, "grupo");
    await resolve(id, 0, [["rs", 6], ["tercero", 4]]);
    await resolve(id, 1, [["rs", 9]]);
    await resolve(id, 2, [["rs", 5]]);
    await resolve(id, 3, [["rs", 11]]);
    await balances(id); await flags(id);
  },
  // Casos 8 y 9: fondeo tras disputa/resolución y withdraw-remaining-funds.
  async 89() {
    const id = await deploy([10, 20]);
    await fund(id, 30);
    await withdraw(id, [["rs", 30]]);
    await dispute(id, 0, "grupo");
    await fund(id, 3, "donante");
    await resolve(id, 0, [["rs", 10]]);
    await fund(id, 2, "donante");
    await withdraw(id, [["rs", 5]]);
    await dispute(id, 1, "grupo");
    await resolve(id, 1, [["rs", 5]]);
    await balances(id); await flags(id);
    await fund(id, 10, "donante");
    await withdraw(id, [["rs", 100]]);
    await withdraw(id, [["rs", 1]], "grupo");
    await withdraw(id, [["tercero", 7]]);
    await balances(id);
    await withdraw(id, [["rs", await contractBalance(id)]]);
    await fund(id, 1, "donante");
    await withdraw(id, [["donante", 1]]);
    await balances(id); await flags(id);
  },
};

for (const c of (process.env.CASES || "0").split(",")) {
  try {
    console.log(`\n===== CASO ${c} =====`);
    await setup();
    await CASES[c]();
  } catch (e) {
    log("ERROR caso", c, String(e?.response?.data?.extras?.result_codes ? json(e.response.data.extras.result_codes) : e?.message || e).slice(0, 400));
  }
}
