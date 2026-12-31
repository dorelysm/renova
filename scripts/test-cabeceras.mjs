// CSP de las páginas (origen del bucket igual que las URL firmadas) y mensajes de error al cliente.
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
await check("proxy: /api queda fuera del matcher y las páginas dentro", async () => {
  for (const url of ["/api", "/api/imagenes", "/api/evidencias/subir"]) eq(coincide({ config, url }), false, url);
  for (const url of ["/", "/verificar", "/grupo", "/grupo/x.png"]) eq(coincide({ config, url }), true, url);
});

for (const [ok, nombre] of resultados) console.log(ok ? "OK  " : "FALLA", nombre);
const fallos = resultados.filter(([ok]) => !ok).length;
console.log(`\n${resultados.length - fallos}/${resultados.length} pasaron`);
process.exit(fallos ? 1 : 0);
