// Elección de firmante (Pollar o Wallets Kit) según la cuenta de origen del XDR,
// y los flujos que la usan, con Pollar, la wallet, React y la red simulados.
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { mock } from "node:test";
import { fileURLToPath } from "node:url";
import { Account, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import ts from "typescript";
import { elegirFirmante } from "../src/lib/stellar/firmante.ts";

const res = [];
const check = (nombre, obtenido, esperado) =>
  res.push([obtenido === esperado, obtenido === esperado ? nombre : `${nombre} -> esperado ${esperado}, obtenido ${obtenido}`]);

const origen = Keypair.random().publicKey();
const otra = Keypair.random().publicKey();
const tx = new TransactionBuilder(new Account(origen, "1"), { fee: "100", networkPassphrase: Networks.TESTNET })
  .addOperation(Operation.manageData({ name: "a", value: "b" }))
  .setTimeout(60)
  .build();
const xdr = tx.toXDR();
const feeBump = TransactionBuilder.buildFeeBumpTransaction(Keypair.random(), "200", tx, Networks.TESTNET).toXDR();

check("1. misma dirección: firma Pollar", elegirFirmante(xdr, origen), "pollar");
check("2. otra dirección: firma la wallet", elegirFirmante(xdr, otra), "wallet");
check("3. sin dirección recordada: firma la wallet", elegirFirmante(xdr, null), "wallet");
check("4. XDR ilegible con dirección recordada: error", elegirFirmante("no-es-xdr", origen), "ilegible");
check("5. XDR ilegible sin dirección: nada cambia", elegirFirmante("no-es-xdr", null), "wallet");
check("6. fee-bump: manda el origen de la transacción interna", elegirFirmante(feeBump, origen), "pollar");

// ---------- Simulaciones ----------
const T = (globalThis.T = { log: [], slots: [], i: 0 });

const STUBS = {
  "@pollar/core": "export class PollarClient { constructor(o) { T.opciones.push(o); return T.cliente; } }",
  "@pollar/react": "export const PollarProvider = () => null; export const usePollar = () => T.usePollar();",
  "@pollar/react/styles.css": "",
  "@creit.tech/stellar-wallets-kit/sdk": `export const StellarWalletsKit = {
    init() { T.log.push("kit.init"); },
    async authModal() { T.log.push("kit.modal"); return { address: "G-KIT" }; },
    async signTransaction() { T.log.push("kit.firma"); return { signedTxXdr: "firmado-kit" }; } };`,
  "@creit.tech/stellar-wallets-kit/modules/utils": "export const defaultModules = () => [];",
  "@creit.tech/stellar-wallets-kit/types": "export const Networks = { TESTNET: 'testnet' };",
  "next/server": "export const connection = async () => {};",
  "next/dynamic": "export default () => () => null;",
  react: `export function useState(v) { const i = T.i++; if (!(i in T.slots)) T.slots[i] = v;
      return [T.slots[i], (n) => { T.slots[i] = n; }]; }
    export const useEffect = () => {}; export const useCallback = (f) => f;
    export const useSyncExternalStore = (_s, leer) => leer();`,
  "react/jsx-runtime": "export const jsx = (type, props) => ({ type, props }); export const jsxs = jsx; export const Fragment = 'f';",
};

const SRC = new URL("../src/", import.meta.url);
registerHooks({
  resolve(spec, ctx, next) {
    if (spec in STUBS && ctx.parentURL?.startsWith(SRC.href)) return { url: `stub:${spec}`, shortCircuit: true };
    const base = spec.startsWith("@/")
      ? new URL(spec.slice(2), SRC)
      : spec.startsWith(".") && ctx.parentURL?.startsWith(SRC.href) ? new URL(spec, ctx.parentURL) : null;
    if (base) {
      for (const ext of ["", ".ts", ".tsx"]) {
        const u = new URL(base.href + ext);
        if (/\.tsx?$/.test(u.pathname) && existsSync(fileURLToPath(u))) return { url: u.href, shortCircuit: true };
      }
    }
    return next(spec, ctx);
  },
  load(url, ctx, next) {
    if (url.startsWith("stub:")) return { format: "module", source: STUBS[url.slice(5)], shortCircuit: true };
    if (url.startsWith(SRC.href)) {
      const source = ts.transpileModule(readFileSync(fileURLToPath(new URL(url.split("?")[0])), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
      }).outputText;
      return { format: "module", source, shortCircuit: true };
    }
    return next(url, ctx);
  },
});
const cargar = (ruta) => import(new URL(ruta, SRC).href);

const almacen = new Map();
globalThis.localStorage = {
  getItem: (k) => almacen.get(k) ?? null,
  setItem: (k, v) => almacen.set(k, v),
  removeItem: (k) => almacen.delete(k),
};
globalThis.window = { location: { assign: (u) => T.log.push(`ir ${u}`) } };
const json = (cuerpo, status = 200) => new Response(JSON.stringify(cuerpo), { status });
globalThis.fetch = async (url) => {
  const ruta = String(url).split("?")[0];
  T.log.push(ruta);
  if (ruta in T.rutas) return T.rutas[ruta]();
  throw new Error(`fetch inesperado: ${ruta}`);
};

/** Sesión de Pollar simulada; cada caso la reescribe. */
function reiniciar(cambios = {}) {
  const s = { step: "authenticated", verified: true, address: origen, custody: "internal",
    firma: { status: "signed", signedXdr: "firmado-pollar" }, ready: async () => {}, logout: async () => {}, ...cambios };
  T.s = s;
  T.log = [];
  T.slots = [];
  T.opciones = [];
  T.firmas = [];
  almacen.clear();
  almacen.set("renova_pollar_wallet", origen);
  T.cliente = {
    ready: () => s.ready(),
    getAuthState: () => { T.log.push("sesion"); return { step: s.step, verified: s.verified }; },
    getWallet: () => (s.address ? { address: s.address, custody: s.custody } : null),
    getUserProfile: () => ({ mail: "d@example.test" }),
    signTx: async (x, o) => { T.log.push("pollar.firma"); T.firmas.push([x, o]); return s.firma; },
    logout: async () => { T.log.push("pollar.logout"); await s.logout(); s.step = "idle"; },
    onConfirmationRequest: (cb) => { cb(s.pendientes ?? []); return () => T.log.push("desuscrito"); },
  };
  T.rutas = { "/api/config/pollar": () => json({ clave: "pub_testnet_x" }) };
}

const mensaje = (p) => p.then(() => "sin error", (e) => e.message);
/** Avanza el reloj simulado hasta que la promesa termine (o se agote `max`). */
async function conReloj(promesa, max) {
  let fin = null;
  mensaje(promesa).then((m) => (fin = m));
  let t = 0;
  for (; t <= max && fin === null; t += 200) {
    for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
    if (fin === null) mock.timers.tick(200);
  }
  return { fin: fin ?? "colgado", t };
}
const veces = (x) => T.log.filter((l) => l === x).length;
const delKit = () => T.log.filter((l) => l.startsWith("kit.")).length;

// ---------- Filtrado de la llave ----------
const { clavePollar } = await cargar("lib/pollar.ts");
const { GET } = await cargar("app/api/config/pollar/route.ts");
for (const [valor, esperado] of [
  [undefined, null], ["   ", null], ["sec_testnet_abc", null], ["pub_mainnet_abc", null],
  ["xpub_testnet_abc", null], ["  pub_testnet_abc \n", "pub_testnet_abc"],
]) {
  if (valor === undefined) delete process.env.POLLAR_PUBLISHABLE_KEY;
  else process.env.POLLAR_PUBLISHABLE_KEY = valor;
  check(`7. llave ${JSON.stringify(valor) ?? "ausente"}: función`, clavePollar(), esperado);
  check(`7. llave ${JSON.stringify(valor) ?? "ausente"}: ruta`, (await (await GET()).json()).clave, esperado);
}

// ---------- Cliente único ----------
reiniciar();
const sinLlave = await cargar("components/auth/pollar/cliente.ts?sinllave");
T.rutas["/api/config/pollar"] = () => json({ clave: null });
check("8. sin llave: no hay cliente", await sinLlave.clientePollar(), null);
check("8. sin llave: no se construye PollarClient", T.opciones.length, 0);

const C = await cargar("components/auth/pollar/cliente.ts");
T.rutas["/api/config/pollar"] = () => json({}, 500);
check("9. config caída: error", /no está disponible/.test(await mensaje(C.clientePollar())), true);
T.rutas["/api/config/pollar"] = () => json({ clave: "pub_testnet_x" });
const unico = T.cliente;
const [c1, c2] = await Promise.all([C.clientePollar(), C.clientePollar()]);
check("9. config caída: se puede reintentar, una sola instancia", c1 === unico && c2 === unico && T.opciones.length === 1, true);
check("10. cliente en testnet", T.opciones[0].stellarNetwork, "testnet");
check("10. cliente pide confirmación", T.opciones[0].confirmation, "prompt");

/** El cliente ya está en caché: se reescribe el mismo objeto. */
function sesion(cambios) {
  reiniciar(cambios);
  Object.assign(unico, T.cliente);
}

// ---------- Espera de la sesión ----------
mock.timers.enable({ apis: ["setTimeout", "Date"] });
sesion({ verified: false });
setTimeout(() => (T.s.verified = true), 3000);
check("11. espera a que la sesión se verifique", (await conReloj(C.direccionVerificada(unico), 20000)).fin, "sin error");
for (const [nombre, cambios, min, max] of [
  ["12. sin sesión (idle): vence de inmediato", { step: "idle" }, 0, 400],
  ["13. nunca verificada: sin confirmar a los 15 s", { verified: false }, 15000, 16000],
  ["14. sin dirección: wallet preparándose a los 15 s", { address: null }, 15000, 16000],
  ["15. ready() colgado: corta a los 15 s", { ready: () => new Promise(() => {}) }, 15000, 16000],
]) {
  sesion(cambios);
  const r = await conReloj(C.direccionVerificada(unico), 20000);
  check(nombre, (cambios.step ? /venció/ : cambios.address === null ? /preparando/ : /No se pudo confirmar|tardó demasiado/).test(r.fin) && !r.fin.includes("Salir") && r.t >= min && r.t <= max, true);
}
for (const custody of ["smart", "external"]) {
  sesion({ custody });
  check(`16. wallet ${custody}: rechazada`, /solo admite/.test((await conReloj(C.direccionVerificada(unico), 1000)).fin), true);
  check(`16. wallet ${custody}: cierra Pollar y olvida`, veces("pollar.logout") === 1 && almacen.size === 0, true);
}

// ---------- firmarConWallet: nunca cae a Wallets Kit ----------
const { firmarConWallet } = await cargar("components/habilitacion/firmar.ts");
for (const [nombre, cambios, error, firmas, entrada = xdr] of [
  ["17. sesión vencida", { step: "idle" }, /venció/, 0],
  ["18. sesión sin verificar", { verified: false }, /No se pudo confirmar/, 0],
  ["19. otra cuenta de Pollar", { address: otra }, /no es la de tu sesión/, 0],
  ["20. firma cancelada", { firma: { status: "error", code: "SDK_CONFIRMATION_DECLINED" } }, /Cancelaste/, 1],
  ["21. confirmación no disponible", { firma: { status: "error", code: "SDK_CONFIRMATION_UNAVAILABLE" } }, /No se pudo mostrar/, 1],
  ["22. co-firmante pendiente", { firma: { status: "cosign_pending" } }, /co-firmante/, 1],
  ["23. error genérico", { firma: { status: "error", code: "X" } }, /no pudo firmar/, 1],
  ["24. XDR ilegible", {}, /No se pudo leer/, 0, "no-es-xdr"],
]) {
  sesion(cambios);
  const { fin } = await conReloj(firmarConWallet(entrada), 20000);
  check(`${nombre}: error claro`, error.test(fin), true);
  check(`${nombre}: sin Wallets Kit`, delKit(), 0);
  check(`${nombre}: llamadas a signTx`, veces("pollar.firma"), firmas);
}
mock.timers.reset();

sesion();
check("25. sesión correcta: firma Pollar", await firmarConWallet(xdr), "firmado-pollar");
check("25. sin patrocinio", T.firmas[0]?.[1].skipSponsorship, true);
check("25. sin Wallets Kit", delKit(), 0);
sesion();
almacen.set("renova_pollar_wallet", otra);
check("26. origen distinto del recordado: firma la wallet", await firmarConWallet(xdr), "firmado-kit");
check("26. no toca Pollar", veces("sesion") + veces("pollar.firma"), 0);

// ---------- Donar: comprobar antes de preparar ----------
const { default: Donar } = await cargar("components/donaciones/Donar.tsx");
const buscar = (nodo, si) => {
  if (Array.isArray(nodo)) return nodo.map((n) => buscar(n, si)).find(Boolean);
  if (!nodo?.props) return undefined;
  return si(nodo) ? nodo : buscar(nodo.props.children, si);
};
const pintar = (componente, props) => ((T.i = 0), componente(props));
async function donar() {
  const props = { campanaId: "c1", restante: 100, wallet: origen };
  let arbol = pintar(Donar, props);
  buscar(arbol, (n) => n.props.id === "monto").props.onChange({ target: { value: "5" } });
  buscar(arbol, (n) => n.type === "input" && n.props.required && n.props.type === "checkbox").props.onChange({ target: { checked: true } });
  arbol = pintar(Donar, props);
  await buscar(arbol, (n) => n.type === "form").props.onSubmit({ preventDefault() {} });
  return buscar(pintar(Donar, props), (n) => n.props.role === "alert")?.props.children;
}
const rutasAporte = () => {
  T.rutas["/api/aportes/preparar"] = () => json({ xdr });
  T.rutas["/api/aportes/confirmar"] = () => json({ hash: "h1" });
};

mock.timers.enable({ apis: ["setTimeout", "Date"] });
for (const [nombre, cambios, esperado] of [
  ["27. Donar con sesión vencida", { step: "idle" }, /venció/],
  ["28. Donar sin verificar a tiempo", { verified: false }, /No se pudo confirmar/],
  ["29. Donar con otra cuenta", { address: otra }, /no es la de tu sesión/],
]) {
  sesion(cambios);
  rutasAporte();
  let error;
  await conReloj(donar().then((e) => (error = e)), 20000);
  check(`${nombre}: muestra error`, esperado.test(error), true);
  check(`${nombre}: no llama a preparar`, veces("/api/aportes/preparar"), 0);
  check(`${nombre}: sin Wallets Kit`, delKit(), 0);
}
mock.timers.reset();

sesion();
rutasAporte();
check("30. Donar correcto: sin error", await donar(), undefined);
const orden = T.log.filter((l) => ["sesion", "/api/aportes/preparar", "pollar.firma", "/api/aportes/confirmar"].includes(l));
check("30. orden: sesión, preparar, firmar, confirmar", orden.join(" > "),
  "sesion > /api/aportes/preparar > sesion > pollar.firma > /api/aportes/confirmar");

// ---------- Salir ----------
const { default: LogoutButton } = await cargar("components/auth/LogoutButton.tsx");
mock.timers.enable({ apis: ["setTimeout", "Date"] });
for (const [nombre, cambios, guardado, quedan, avisos] of [
  ["31. Salir con Pollar", {}, "renova_pollar_wallet", 0, 0],
  ["31b. Salir con ingreso de Pollar a medias", { step: "idle" }, "renova_pollar_sesion", 0, 0],
  ["32. Salir si Pollar falla", { logout: () => Promise.reject(new Error("x")) }, "renova_pollar_wallet", 1, 1],
  ["33. Salir si Pollar se cuelga", { logout: () => new Promise(() => {}) }, "renova_pollar_wallet", 1, 1],
  ["34. Salir sin Pollar", {}, null, 0, 0],
]) {
  sesion(cambios);
  almacen.clear();
  if (guardado) almacen.set(guardado, origen);
  window.alert = () => T.log.push("aviso");
  T.rutas["/api/auth/logout"] = () => json({});
  const r = await conReloj(LogoutButton().props.onClick(), 20000);
  check(`${nombre}: primero cierra Renova`, T.log[0], "/api/auth/logout");
  check(`${nombre}: datos guardados`, almacen.size, quedan);
  check(`${nombre}: avisa`, veces("aviso"), avisos);
  check(`${nombre}: redirige`, r.fin === "sin error" && veces("ir /") === 1, true);
  check(`${nombre}: logout de Pollar`, veces("pollar.logout"), guardado ? 1 : 0);
}
mock.timers.reset();

// ---------- Confirmaciones pendientes ----------
let rechazadas = 0;
sesion({ pendientes: [{ reject: () => rechazadas++ }] });
C.rechazarPendientes(unico);
check("34b. al salir de la pantalla se rechaza lo pendiente", rechazadas === 1 && veces("desuscrito") === 1, true);

// ---------- Ingreso ----------
const { default: PanelIngreso } = await cargar("components/auth/pollar/PanelIngreso.tsx");
function panel(verificacion) {
  sesion();
  almacen.clear();
  T.usePollar = () => ({ wallet: { address: origen }, isAuthenticated: true, getClient: () => unico,
    openLoginModal: () => T.log.push("modal") });
  T.rutas["/api/auth/challenge"] = () => json({ xdr });
  T.rutas["/api/auth/verify"] = () => verificacion;
  const Cuenta = PanelIngreso({ client: unico, abrir: false }).props.children.type;
  const arbol = pintar(Cuenta, {});
  return (texto) => buscar(arbol, (n) => n.type === "button" && n.props.children === texto).props.onClick();
}
let pulsar = panel(json({ destino: "/donador" }));
check("35. sesión guardada: no ingresa sola", T.log.length, 0);
await pulsar("Continuar con esta cuenta");
check("36. ingreso correcto: recuerda la dirección", almacen.get("renova_pollar_wallet"), origen);
check("36. ingreso correcto: va al destino", veces("ir /donador"), 1);
pulsar = panel(json({}, 401));
await pulsar("Continuar con esta cuenta");
check("37. verify falla: no recuerda la dirección", almacen.size, 0);
check("37. verify falla: no redirige", T.log.some((l) => l.startsWith("ir ")), false);
pulsar = panel(json({}));
almacen.set("renova_pollar_wallet", origen);
await pulsar("Usar otra cuenta");
check("38. otra cuenta: cierra, olvida y abre el modal", veces("pollar.logout") === 1 && veces("modal") === 1 && almacen.get("renova_pollar_wallet") === undefined && almacen.has("renova_pollar_sesion"), true);

for (const [ok, n] of res) console.log(`${ok ? "OK " : "FAIL"} ${n}`);
const fallos = res.filter(([ok]) => !ok).length;
console.log(`\n${res.length - fallos}/${res.length} pruebas correctas`);
process.exit(fallos ? 1 : 0);
