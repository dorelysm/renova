// Límite de tamaño de las subidas: el cuerpo se corta aunque Content-Length falte o mienta.
import { registerHooks } from "node:module";
import { PGlite } from "@electric-sql/pglite";
import { migrate } from "./lib/db.mjs";
import { MAX_SUBIDAS, VENTANA_SUBIDAS_SEG, leerFormulario } from "../src/lib/subida.ts";

const resultados = [];
async function check(nombre, fn) {
  try { await fn(); resultados.push([true, nombre]); } catch (e) { resultados.push([false, `${nombre} -> ${e.message}`]); }
}
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: esperado ${b}, obtenido ${a}`); };

// Bytes binarios (incluye 0x00, CR y LF) para comprobar que el archivo llega intacto.
const binario = new Uint8Array(200_000).map((_, i) => (i * 31) % 256);
const form = new FormData();
form.set("archivo", new File([binario], "a.bin", { type: "application/octet-stream" }));
form.set("descripcion", "ñandú");
const base = new Response(form);
const tipo = base.headers.get("content-type");
const cuerpo = new Uint8Array(await base.arrayBuffer());

/** Petición en trozos; `estado` registra cuántos se pidieron y si se canceló. */
function peticion(bytes, { largo } = {}) {
  const estado = { leidos: 0, cancelado: false };
  const body = new ReadableStream({
    pull(c) {
      if (estado.leidos >= bytes.length) return c.close();
      c.enqueue(bytes.slice(estado.leidos, estado.leidos + 16_384));
      estado.leidos += 16_384;
    },
    cancel() { estado.cancelado = true; },
  }, { highWaterMark: 0 });
  const headers = { "content-type": tipo, ...(largo === undefined ? {} : { "content-length": String(largo) }) };
  return { req: new Request("http://x/", { method: "POST", headers, body, duplex: "half" }), estado };
}

await check("sin Content-Length, justo en el límite: se acepta y el archivo llega intacto", async () => {
  const f = await leerFormulario(peticion(cuerpo).req, cuerpo.length);
  eq(typeof f, "object", "resultado");
  eq(Buffer.compare(Buffer.from(await f.get("archivo").arrayBuffer()), Buffer.from(binario)), 0, "bytes");
  eq(f.get("descripcion"), "ñandú", "campo de texto");
});
await check("un byte por encima del límite: se rechaza", async () => {
  eq(await leerFormulario(peticion(cuerpo).req, cuerpo.length - 1), "grande", "resultado");
});
await check("Content-Length falso (menor): se corta el stream", async () => {
  const p = peticion(cuerpo, { largo: 10 });
  eq(await leerFormulario(p.req, 20_000), "grande", "resultado");
  eq(p.estado.cancelado, true, "cancelado");
  eq(p.estado.leidos < cuerpo.length, true, "no se leyó todo");
});
await check("Content-Length por encima del límite: se rechaza sin leer", async () => {
  const p = peticion(cuerpo, { largo: cuerpo.length });
  eq(await leerFormulario(p.req, 20_000), "grande", "resultado");
  eq(p.estado.leidos, 0, "leídos");
  eq(p.estado.cancelado, true, "cancelado");
});
await check("cuerpo que no es multipart o falta: inválida", async () => {
  eq(await leerFormulario(new Request("http://x/", { method: "POST", body: "hola" }), 100), "invalida", "texto");
  eq(await leerFormulario(new Request("http://x/", { method: "POST" }), 100), "invalida", "vacío");
});

await check("Content-Length igual al límite: se acepta", async () => {
  eq(typeof (await leerFormulario(peticion(cuerpo, { largo: cuerpo.length }).req, cuerpo.length)), "object", "resultado");
});

// recibirSubida usa alias "@/": se resuelven aquí y la base es PGlite en memoria.
registerHooks({
  resolve(id, ctx, siguiente) {
    if (id === "@/lib/db") return { url: "data:text/javascript,export const db = () => globalThis.baseDePrueba;", shortCircuit: true };
    if (id.startsWith("@/")) return siguiente(new URL(`../src/${id.slice(2)}.ts`, import.meta.url).href, ctx);
    return siguiente(id, ctx);
  },
});
const { recibirSubida } = await import("../src/lib/recibir-subida.ts");
const pg = new PGlite();
const base2 = {
  async query(sql, params) {
    if (params?.length) return pg.query(sql, params);
    const r = await pg.exec(sql);
    return r[r.length - 1] ?? { rows: [] };
  },
};
await migrate(base2);
globalThis.baseDePrueba = base2;

await check("límite de subidas por usuario: la siguiente recibe 429 sin leer el cuerpo; otro usuario no se afecta", async () => {
  const subir = (id, p = peticion(cuerpo)) => recibirSubida(p.req, id, cuerpo.length, "muy grande");
  for (let i = 0; i < MAX_SUBIDAS; i++) eq((await subir("u1")) instanceof FormData, true, `subida ${i + 1}`);
  const p = peticion(cuerpo);
  const r = await subir("u1", p);
  eq(r.status, 429, "estado");
  eq(r.headers.get("retry-after"), String(VENTANA_SUBIDAS_SEG), "Retry-After");
  eq(p.estado.leidos, 0, "leídos");
  eq((await subir("u2")) instanceof FormData, true, "otro usuario");
});
await check("recibirSubida: 413 con el mensaje de la ruta y 400 si no es multipart", async () => {
  const grande = await recibirSubida(peticion(cuerpo).req, "u3", 1, "muy grande");
  eq(grande.status, 413, "estado");
  eq((await grande.json()).error, "muy grande", "mensaje");
  eq((await recibirSubida(new Request("http://x/", { method: "POST", body: "hola" }), "u3", 100, "x")).status, 400, "inválida");
});
await check("si la base del límite falla, la subida no se bloquea", async () => {
  globalThis.baseDePrueba = { query: async () => { throw new Error("sin base"); } };
  const log = console.error;
  console.error = () => {};
  try {
    eq((await recibirSubida(peticion(cuerpo).req, "u1", cuerpo.length, "x")) instanceof FormData, true, "resultado");
  } finally {
    console.error = log;
    globalThis.baseDePrueba = base2;
  }
});
await pg.close();

// Las tres rutas rechazan otro origen antes de mirar la sesión o el cuerpo (next/server y la sesión, simulados).
const simulado = (codigo) => ({ url: `data:text/javascript,${encodeURIComponent(codigo)}`, shortCircuit: true });
registerHooks({
  resolve(id, ctx, siguiente) {
    if (id === "next/server") return simulado("export const connection = async () => {}; export const NextResponse = Response;");
    if (id === "@/lib/auth/session") return simulado("export const requireRole = async () => { throw new Error('sesion'); };");
    return siguiente(id, ctx);
  },
});
for (const ruta of ["imagenes", "evidencias/subir", "especie/[id]/recepcion"]) {
  await check(`${ruta}: otro origen recibe 400; el propio y sin Origin llegan a la sesión`, async () => {
    const { POST } = await import(`../src/app/api/${ruta}/route.ts`);
    const pedir = async (origen) => {
      const p = peticion(cuerpo);
      p.req.headers.set("host", "renova.test");
      if (origen) p.req.headers.set("origin", origen);
      const r = await POST(p.req, {}).then((x) => x.status, (e) => e.message);
      eq(p.estado.leidos, 0, "leídos");
      return r;
    };
    eq(await pedir("https://ajeno.test"), 400, "ajeno");
    eq(await pedir("https://renova.test"), "sesion", "propio");
    eq(await pedir(null), "sesion", "sin Origin");
  });
}

for (const [ok, nombre] of resultados) console.log(ok ? "OK  " : "FALLA", nombre);
const fallos = resultados.filter(([ok]) => !ok).length;
console.log(`\n${resultados.length - fallos}/${resultados.length} pasaron`);
process.exit(fallos ? 1 : 0);
