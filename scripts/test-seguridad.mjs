// Defensas de la autenticación (issue #33): nonce de un solo uso, límite de peticiones, revocación y validación de POST.
import { PGlite } from "@electric-sql/pglite";
import { migrate, seed } from "./lib/db.mjs";
import { marcarNonceUsado, permitirPeticion, revocarSesiones, ipDe, solicitudPostValida } from "../src/lib/auth/seguridad.ts";

const db = new PGlite();
const client = {
  async query(sql, params) {
    if (params && params.length) return db.query(sql, params);
    const res = await db.exec(sql);
    return res[res.length - 1] ?? { rows: [] };
  },
};
const ENV = {
  SEED_ADMIN_WALLET: "GTESTADMINAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  SEED_RS_WALLET: "GTESTRSAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  SEED_GRUPO_WALLET: "GTESTGRUPOAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
};
const resultados = [];
async function check(nombre, fn) {
  try { await fn(); resultados.push([true, nombre]); } catch (e) { resultados.push([false, `${nombre} -> ${e.message}`]); }
}
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: esperado ${b}, obtenido ${a}`); };
const cab = (o) => ({ get: (k) => o[k.toLowerCase()] ?? null });

await migrate(client);
await seed(client, { demo: true, env: ENV, warn: () => {} });

await check("nonce: la primera vez pasa y reutilizarlo se rechaza (replay)", async () => {
  eq(await marcarNonceUsado(client, "nonce-abc"), true, "primera vez");
  eq(await marcarNonceUsado(client, "nonce-abc"), false, "segunda vez");
  eq(await marcarNonceUsado(client, "otro-nonce"), true, "otro nonce");
  eq(await marcarNonceUsado(client, ""), false, "vacío");
});
await check("nonce: los de más de un día se limpian", async () => {
  await marcarNonceUsado(client, "viejo");
  await db.query("UPDATE nonce_usado SET usado_en = now() - interval '2 days' WHERE nonce = 'viejo'");
  await marcarNonceUsado(client, "nuevo");
  eq((await db.query("SELECT count(*)::int n FROM nonce_usado WHERE nonce = 'viejo'")).rows[0].n, 0, "viejo borrado");
});
await check("límite: permite hasta el máximo y bloquea el siguiente, por clave", async () => {
  const t = new Date("2026-12-19T12:00:10Z");
  for (let i = 0; i < 3; i++) eq(await permitirPeticion(client, "verify:1.1.1.1", 3, 60, t), true, `petición ${i + 1}`);
  eq(await permitirPeticion(client, "verify:1.1.1.1", 3, 60, t), false, "la 4.ª se bloquea");
  eq(await permitirPeticion(client, "verify:2.2.2.2", 3, 60, t), true, "otra IP no se afecta");
  eq(await permitirPeticion(client, "challenge:1.1.1.1", 3, 60, t), true, "otra ruta no se afecta");
});
await check("límite: la ventana siguiente vuelve a permitir y se limpian las vencidas", async () => {
  const t1 = new Date("2026-12-19T12:00:10Z"), t2 = new Date("2026-12-19T12:01:10Z"), t3 = new Date("2026-12-19T12:10:00Z");
  eq(await permitirPeticion(client, "verify:1.1.1.1", 3, 60, t2), true, "ventana nueva");
  await permitirPeticion(client, "x", 1, 60, t3);
  eq((await db.query("SELECT count(*)::int n FROM limite_peticion WHERE clave = 'verify:1.1.1.1'")).rows[0].n, 0, "ventanas vencidas borradas");
  void t1;
});
await check("revocar sesiones sube token_version solo del usuario indicado", async () => {
  const [a, b] = (await db.query("SELECT id FROM usuario ORDER BY id LIMIT 2")).rows.map((r) => r.id);
  const v = async (id) => (await db.query("SELECT token_version v FROM usuario WHERE id = $1", [id])).rows[0].v;
  eq(await v(a), 0, "inicial");
  await revocarSesiones(client, a); await revocarSesiones(client, a);
  eq(await v(a), 2, "subió dos veces");
  eq(await v(b), 0, "el otro no cambia");
});
await check("ipDe en Railway: usa X-Real-IP (IPv4 e IPv6) e ignora un x-forwarded-for falsificado", async () => {
  for (const ip of ["198.51.100.7", "2001:db8::1"]) {
    eq(ipDe(cab({ "x-forwarded-for": "203.0.113.5, 10.0.0.2", "x-real-ip": ip }), true), ip, ip);
    eq(ipDe(cab({ "x-real-ip": ` ${ip} ` }), true), ip, `con espacios ${ip}`);
  }
});
await check("ipDe en Railway: sin X-Real-IP válido devuelve desconocida", async () => {
  eq(ipDe(cab({ "x-forwarded-for": "203.0.113.5" }), true), "desconocida", "solo xff");
  eq(ipDe(cab({}), true), "desconocida", "sin cabeceras");
  for (const v of ["", "no-es-ip", "999.1.1.1", "198.51.100.7, 10.0.0.2", "198.51.100.7:443", "1".repeat(5000)]) {
    eq(ipDe(cab({ "x-real-ip": v, "x-forwarded-for": "203.0.113.5" }), true), "desconocida", `inválida ${v.slice(0, 30)}`);
  }
});
await check("ipDe fuera de Railway no confía en ninguna cabecera", async () => {
  eq(ipDe(cab({ "x-forwarded-for": "203.0.113.5", "x-real-ip": "198.51.100.7" }), false), "desconocida", "ambas");
});
await check("ipDe: el valor por defecto sigue a RAILWAY_PROJECT_ID", async () => {
  const antes = process.env.RAILWAY_PROJECT_ID;
  const h = cab({ "x-real-ip": "198.51.100.7" });
  try {
    delete process.env.RAILWAY_PROJECT_ID;
    eq(ipDe(h), "desconocida", "sin variable");
    process.env.RAILWAY_PROJECT_ID = "";
    eq(ipDe(h), "desconocida", "variable vacía");
    process.env.RAILWAY_PROJECT_ID = "proyecto-de-prueba";
    eq(ipDe(h), "198.51.100.7", "con variable");
  } finally {
    if (antes === undefined) delete process.env.RAILWAY_PROJECT_ID;
    else process.env.RAILWAY_PROJECT_ID = antes;
  }
});
await check("POST: exige JSON y rechaza un Origin de otro sitio", async () => {
  const json = { "content-type": "application/json", host: "renova.app" };
  eq(solicitudPostValida(cab({ ...json, origin: "https://renova.app" })), true, "mismo origen");
  eq(solicitudPostValida(cab(json)), true, "sin Origin (no navegador)");
  eq(solicitudPostValida(cab({ ...json, origin: "https://malo.example" })), false, "otro origen");
  eq(solicitudPostValida(cab({ ...json, origin: "no-es-url" })), false, "origen inválido");
  eq(solicitudPostValida(cab({ "content-type": "application/x-www-form-urlencoded", host: "renova.app" })), false, "formulario");
  eq(solicitudPostValida(cab({ "content-type": "text/plain", host: "renova.app" })), false, "texto");
  eq(solicitudPostValida(cab({ host: "renova.app", origin: "https://renova.app" }), { json: false }), true, "logout sin cuerpo");
  eq(solicitudPostValida(cab({ ...json, "x-forwarded-host": "renova.app", host: "interno:3000", origin: "https://renova.app" })), true, "detrás de proxy");
});

const fallos = resultados.filter(([ok]) => !ok);
for (const [ok, n] of resultados) console.log(`${ok ? "OK  " : "FAIL"} ${n}`);
console.log(`\n${resultados.length - fallos.length}/${resultados.length} pruebas pasan`);
await db.close();
process.exit(fallos.length ? 1 : 0);
