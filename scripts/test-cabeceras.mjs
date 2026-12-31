// CSP de las páginas (origen del bucket igual que las URL firmadas) y mensajes de error al cliente.
import { readdirSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { origenBucket, politicaCsp } from "../src/lib/csp.ts";
import { mensajeSeguro } from "../src/lib/errores.ts";

const resultados = [];
async function check(nombre, fn) {
  try { await fn(); resultados.push([true, nombre]); } catch (e) { resultados.push([false, `${nombre} -> ${e.message}`]); }
}
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: esperado ${b}, obtenido ${a}`); };

for (const [estilo, endpoint] of [["path", "http://s3.localhost:9000"], ["virtual", "https://bucket.ejemplo.dev"]]) {
  await check(`origen del bucket (${estilo}) = el de la URL firmada`, async () => {
    const s3 = new S3Client({ endpoint, region: "auto", credentials: { accessKeyId: "a", secretAccessKey: "b" }, forcePathStyle: estilo === "path" });
    const url = await getSignedUrl(s3, new GetObjectCommand({ Bucket: "renova-pruebas", Key: "x/y.jpg" }));
    eq(origenBucket({ BUCKET_ENDPOINT: endpoint, BUCKET_NAME: "renova-pruebas", BUCKET_URL_STYLE: estilo }), new URL(url).origin, "origen");
  });
}
await check("sin bucket o con endpoint inválido la CSP sigue siendo válida", async () => {
  for (const env of [{}, { BUCKET_ENDPOINT: "no es una url" }, { BUCKET_ENDPOINT: "https://a.dev" }]) {
    eq(origenBucket(env), null, "origen");
    eq(politicaCsp(env).includes("https://www.pollar.xyz; connect-src"), true, "img-src sin bucket");
  }
});
await check("con bucket, su origen entra en img-src", async () => {
  const csp = politicaCsp({ BUCKET_ENDPOINT: "https://s3.ejemplo.dev", BUCKET_NAME: "fotos", BUCKET_URL_STYLE: "virtual" });
  eq(csp.split("; ").find((d) => d.startsWith("img-src")).endsWith(" https://fotos.s3.ejemplo.dev"), true, "img-src");
});
await check("producción sin unsafe-eval; desarrollo con él", async () => {
  eq(politicaCsp({ NODE_ENV: "production" }).includes("unsafe-eval"), false, "producción");
  eq(politicaCsp({ NODE_ENV: "development" }).includes("unsafe-eval"), true, "desarrollo");
});
await check("mensajeSeguro: solo deja pasar las clases indicadas", async () => {
  class ErrorUsuario extends Error {}
  eq(mensajeSeguro("t", new ErrorUsuario("visible"), "genérico", ErrorUsuario), "visible", "propio");
  const log = console.error;
  console.error = () => {};
  try {
    eq(mensajeSeguro("t", new Error("interno"), "genérico", ErrorUsuario), "genérico", "otro");
    eq(mensajeSeguro("t", "texto", "genérico", ErrorUsuario), "genérico", "no Error");
  } finally {
    console.error = log;
  }
});

// proxy.ts usa alias "@/" y "next/server": se resuelven aquí.
registerHooks({
  resolve(id, ctx, siguiente) {
    if (id.startsWith("@/")) return siguiente(new URL(`../src/${id.slice(2)}.ts`, import.meta.url).href, ctx);
    if (id === "next/server") return siguiente("next/server.js", ctx);
    return siguiente(id, ctx);
  },
});
// Next espera AsyncLocalStorage global fuera de su servidor.
globalThis.AsyncLocalStorage = (await import("node:async_hooks")).AsyncLocalStorage;
const { NextRequest } = await import("next/server.js");
const { unstable_doesMiddlewareMatch: coincide } = (await import("next/experimental/testing/server.js")).default;
const { proxy, config } = await import("../src/proxy.ts");
await check("proxy: zona protegida sin token redirige a /ingresar", async () => {
  const r = await proxy(new NextRequest("http://renova.test/grupo/campanas"));
  eq(r.status, 307, "estado");
  eq(r.headers.get("location"), "http://renova.test/ingresar", "destino");
});
await check("proxy: página pública pasa con CSP", async () => {
  const r = await proxy(new NextRequest("http://renova.test/verificar"));
  eq(r.headers.get("x-middleware-next"), "1", "sigue");
  eq(r.headers.get("content-security-policy").startsWith("default-src 'self'"), true, "CSP");
});
const SUBIDAS = ["/api/evidencias/subir", "/api/imagenes", "/api/especie/abc/recepcion"];
await check("proxy: matcher cubre páginas y /api salvo las tres subidas", async () => {
  for (const url of SUBIDAS.flatMap((u) => [u, `${u}/`])) eq(coincide({ config, url }), false, url);
  for (const url of [
    "/", "/verificar", "/grupo", "/grupo/x.png", "/api", "/api/auth/logout", "/api/campanas/guardar",
    "/api/imagenes/x", "/api/imagenes-x", "/api/evidencias/subir/x", "/api/evidencias/subirx",
    "/api/especie/abc", "/api/especie/abc/recepcion/x", "/api/especie/a/b/recepcion",
  ]) eq(coincide({ config, url }), true, url);
});

const HOST = "renova.test";
const pedir = (method, cabeceras = {}, ruta = "/api/campanas/publicar") =>
  proxy(new NextRequest(`http://${HOST}${ruta}`, { method, headers: { host: HOST, ...cabeceras } }));
const pasa = (r, m) => { eq(r.status, 200, `${m} estado`); eq(r.headers.get("x-middleware-next"), "1", `${m} sigue`); };
const rechaza = async (r, m) => {
  eq(r.status, 403, `${m} estado`);
  eq(r.headers.get("x-middleware-next"), null, `${m} no sigue`);
  eq(typeof (await r.json()).error, "string", `${m} error`);
};
const MUTANTES = ["POST", "PUT", "PATCH", "DELETE"];

await check("proxy: escritura en /api con Origin ajeno, null o inválido => 403", async () => {
  for (const method of MUTANTES) {
    for (const origin of ["https://malo.test", "http://sub.renova.test", "http://renova.test:8080", "null", "basura"]) {
      await rechaza(await pedir(method, { origin }), `${method} ${origin}`);
    }
  }
  await rechaza(await pedir("POST", { origin: "https://malo.test" }, "/API/campanas/publicar"), "mayúsculas");
});
await check("proxy: escritura en /api del mismo host o sin Origin pasa (sin exigir JSON)", async () => {
  for (const method of MUTANTES) {
    pasa(await pedir(method, { origin: `http://${HOST}` }), `${method} mismo host`);
    pasa(await pedir(method), `${method} sin Origin`);
    pasa(await pedir(method, { origin: "https://publico.test", "x-forwarded-host": "publico.test" }), `${method} reenviado`);
  }
});
await check("proxy: GET/HEAD/OPTIONS en /api pasan aunque el Origin sea ajeno", async () => {
  for (const method of ["GET", "HEAD", "OPTIONS"]) pasa(await pedir(method, { origin: "https://malo.test" }), method);
});

await check("proxy: escritura ajena => 403 también con la ruta codificada o fuera de /api", async () => {
  for (const ruta of ["/%61pi/campanas/publicar", "/verificar", "/grupo/campanas"]) {
    eq(coincide({ config, url: ruta }), true, ruta);
    await rechaza(await pedir("POST", { origin: "https://malo.test" }, ruta), ruta);
  }
});

// Lo que el matcher excluya tiene que comprobar el origen por su cuenta.
await check("rutas fuera del matcher: son las tres de subida y llaman a solicitudPostValida", async () => {
  const api = new URL("../src/app/api/", import.meta.url);
  const excluidas = readdirSync(api, { recursive: true })
    .map((f) => f.replaceAll("\\", "/"))
    .filter((f) => /(^|\/)route\.[jt]sx?$/.test(f))
    .map((f) => ({ archivo: f, url: `/api/${f.replace(/\/?route\.\w+$/, "").replace(/\[[^\]]+\]/g, "abc")}` }))
    .filter(({ url }) => !coincide({ config, url }));
  eq(excluidas.map((r) => r.url).sort().join(), [...SUBIDAS].sort().join(), "excluidas");
  for (const { archivo } of excluidas) {
    const codigo = readFileSync(new URL(archivo, api), "utf8");
    eq(/if \(!solicitudPostValida\(/.test(codigo), true, `${archivo} comprueba el origen`);
  }
});

for (const [ok, nombre] of resultados) console.log(ok ? "OK  " : "FALLA", nombre);
const fallos = resultados.filter(([ok]) => !ok).length;
console.log(`\n${resultados.length - fallos}/${resultados.length} pasaron`);
process.exit(fallos ? 1 : 0);
