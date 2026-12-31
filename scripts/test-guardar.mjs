// Guardar campaña (ruta): origen/JSON, id en el error para no duplicar borradores y campañas ajenas.
import { registerHooks } from "node:module";
import { PGlite } from "@electric-sql/pglite";
import { migrate } from "./lib/db.mjs";

// next/server, la sesión y la base (PGlite en memoria) se simulan; el resto de "@/" es el código real.
const simulado = (codigo) => ({ url: `data:text/javascript,${encodeURIComponent(codigo)}`, shortCircuit: true });
registerHooks({
  resolve(id, ctx, siguiente) {
    if (id === "next/server") return simulado("export const connection = async () => {}; export const NextResponse = Response;");
    if (id === "@/lib/auth/session") return simulado("export const requireRole = async () => globalThis.usuarioDePrueba;");
    if (id === "@/lib/db") return simulado("export const db = () => ({ connect: async () => ({ ...globalThis.baseDePrueba, release() {} }) });");
    if (id.startsWith("@/")) return siguiente(new URL(`../src/${id.slice(2)}.ts`, import.meta.url).href, ctx);
    return siguiente(id, ctx);
  },
});

const pg = new PGlite();
const base = {
  async query(sql, params) {
    if (params?.length) return pg.query(sql, params);
    const r = await pg.exec(sql);
    return r[r.length - 1] ?? { rows: [] };
  },
};
await migrate(base);
globalThis.baseDePrueba = base;
await base.query("INSERT INTO parametro (clave, valor) VALUES ('presupuesto_minimo','500000') ON CONFLICT (clave) DO NOTHING");

async function grupo(wallet) {
  const u = (await pg.query("INSERT INTO usuario (wallet, rol, nombre) VALUES ($1,'grupo','G') RETURNING id", [wallet])).rows[0];
  await pg.query("INSERT INTO grupo (usuario_id, nombre_organizacion, estado_habilitacion) VALUES ($1,'Org','habilitado')", [u.id]);
  return u;
}
const propio = await grupo("GU1");
const ajeno = await grupo("GU2");
globalThis.usuarioDePrueba = propio;

const { POST } = await import("../src/app/api/campanas/guardar/route.ts");

const resultados = [];
async function check(nombre, fn) {
  try { await fn(); resultados.push([true, nombre]); } catch (e) { resultados.push([false, `${nombre} -> ${e.message}`]); }
}
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: esperado ${b}, obtenido ${a}`); };

const OK = { titulo: "Huerta", descripcion: "d", meta: 10, presupuesto: 1000000, entregables: ["Informe"], hitos: [{ descripcion: "a", monto: 1000000 }] };
const INCOMPLETA = { ...OK, entregables: [] }; // se puede guardar como borrador, pero no enviar

async function pedir(cuerpo, { origen = "https://renova.test", tipo = "application/json" } = {}) {
  const headers = { host: "renova.test", origin: origen, "content-type": tipo };
  const r = await POST(new Request("http://x/", { method: "POST", headers, body: JSON.stringify(cuerpo) }));
  const texto = await r.text();
  return { estado: r.status, texto, json: JSON.parse(texto) };
}
const filas = async () => (await pg.query("SELECT id, titulo, estado FROM campana ORDER BY id")).rows;
const fila = async (id) => (await filas()).find((f) => f.id === id);

await check("Origin ajeno: 400 y no se escribe nada", async () => {
  const antes = (await filas()).length;
  eq((await pedir({ datos: OK }, { origen: "https://ajeno.test" })).estado, 400, "estado");
  eq((await filas()).length, antes, "filas");
});
await check("cuerpo que no se declara JSON: 400 y no se escribe nada", async () => {
  const antes = (await filas()).length;
  eq((await pedir({ datos: OK }, { tipo: "text/plain" })).estado, 400, "estado");
  eq((await filas()).length, antes, "filas");
});
await check("la misma petición con origen propio y JSON sí crea (control)", async () => {
  const antes = (await filas()).length;
  eq((await pedir({ datos: OK })).estado, 200, "estado");
  eq((await filas()).length, antes + 1, "filas");
});

await check("crear y fallar el envío devuelve el id; reintentar con él actualiza el mismo borrador", async () => {
  const antes = (await filas()).length;
  const r1 = await pedir({ datos: INCOMPLETA, enviar: true });
  eq(r1.estado, 400, "estado 1");
  eq((await filas()).length, antes + 1, "filas 1");
  const id = r1.json.id;
  eq((await fila(id))?.estado, "borrador", "estado del borrador con el id devuelto");

  const r2 = await pedir({ id, datos: INCOMPLETA, enviar: true });
  eq(r2.estado, 400, "estado 2");
  eq(r2.json.id, id, "id al fallar otra vez");

  const r3 = await pedir({ id, datos: { ...OK, titulo: "Huerta v2" }, enviar: true });
  eq(r3.estado, 200, "estado 3");
  eq(r3.json.id, id, "id 3");
  eq((await filas()).length, antes + 1, "filas 3");
  eq((await fila(id)).titulo, "Huerta v2", "título");
  eq((await fila(id)).estado, "en_revision", "estado final");
});

await check("error interno tras crear el borrador: 500 con el id", async () => {
  const log = console.error;
  console.error = () => {};
  globalThis.baseDePrueba = {
    query: (sql, params) => sql.includes("presupuesto_minimo") ? Promise.reject(new Error("caída")) : base.query(sql, params),
  };
  try {
    const r = await pedir({ datos: OK, enviar: true });
    eq(r.estado, 500, "estado");
    eq((await fila(r.json.id))?.estado, "borrador", "borrador con el id devuelto");
  } finally {
    console.error = log;
    globalThis.baseDePrueba = base;
  }
});

await check("id de campaña ajena o inexistente: no se repite en la respuesta ni se modifica", async () => {
  globalThis.usuarioDePrueba = ajeno;
  const id = (await pedir({ datos: OK })).json.id;
  globalThis.usuarioDePrueba = propio;
  const antes = JSON.stringify(await filas());
  for (const otro of [id, "00000000-0000-0000-0000-000000000000"]) {
    const r = await pedir({ id: otro, datos: { ...OK, titulo: "Intruso" }, enviar: true });
    eq(r.estado, 400, "estado");
    eq("id" in r.json, false, "clave id");
    eq(r.texto.includes(otro), false, "id en el texto");
  }
  eq(JSON.stringify(await filas()), antes, "filas sin cambios");
});

await pg.close();
for (const [ok, nombre] of resultados) console.log(ok ? "OK  " : "FALLA", nombre);
const fallos = resultados.filter(([ok]) => !ok).length;
console.log(`\n${resultados.length - fallos}/${resultados.length} pasaron`);
process.exit(fallos ? 1 : 0);
