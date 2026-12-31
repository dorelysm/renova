// TLS de la base: configuración efectiva de pg y handshake real contra un servidor local desechable.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import tls from "node:tls";
import pg from "pg";
import { conexionDb } from "./lib/db-ssl.mjs";

const resultados = [];
async function check(nombre, fn) {
  try { await fn(); resultados.push([true, nombre]); } catch (e) { resultados.push([false, `${nombre} -> ${e.message}`]); }
}
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: esperado ${b}, obtenido ${a}`); };

// Construye el cliente sin conectar: connectionParameters es lo que pg usará de verdad.
const cliente = (url, env = {}) => new pg.Client(conexionDb(url, env));
const CA_FALSA = "-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----";
const url = (host, q = "") => `postgres://u:p@${host}:5432/renova${q}`;

const consultas = [
  "",
  "?sslmode=disable",
  "?sslmode=no-verify",
  "?sslmode=require",
  "?sslmode=prefer",
  "?ssl=0",
  "?ssl=false",
  "?uselibpqcompat=true&sslmode=require",
  "?sslnegotiation=direct",
];
const publicos = ["db.ejemplo.com", "x.railway.internal.evil.com", "localhost.evil.com", "8.8.8.8", "[2001:db8::1]"];
for (const host of publicos) {
  await check(`público ${host}: verifica con cualquier parámetro ssl*, con y sin CA`, async () => {
    for (const q of consultas) {
      for (const [env, ca] of [[{}, undefined], [{ DATABASE_CA_CERT: CA_FALSA }, CA_FALSA], [{ DATABASE_CA_CERT: CA_FALSA.replaceAll("\n", "\\n") }, CA_FALSA]]) {
        const { ssl } = cliente(url(host, q), env).connectionParameters;
        const caso = `${q || "(sin parámetros)"}${ca ? " con CA" : ""}`;
        eq(ssl?.rejectUnauthorized, true, `${caso} rejectUnauthorized`);
        eq(ssl.ca, ca, `${caso} ca`);
        eq(ssl.checkServerIdentity, undefined, `${caso} checkServerIdentity`);
      }
    }
  });
}
await check("público: la reescritura conserva host, base, usuario y otros parámetros", async () => {
  const c = cliente(url("db.ejemplo.com", "?sslmode=require&application_name=renova"));
  eq(c.host, "db.ejemplo.com", "host");
  eq(c.database, "renova", "base");
  eq(c.user, "u", "usuario");
  eq(c.password, "p", "clave");
  eq(c.connectionParameters.application_name, "renova", "application_name");
});
await check("URL inválida: lanza en vez de conectar sin TLS", async () => {
  let lanzo = false;
  try { conexionDb("no es una url", {}); } catch { lanzo = true; }
  eq(lanzo, true, "lanza");
});

for (const host of ["db", "localhost", "LOCALHOST", "127.0.0.1", "[::1]", "x.railway.internal"]) {
  await check(`privado ${host}: sin TLS`, async () => {
    for (const q of ["", "?sslmode=disable"]) {
      for (const env of [{}, { DATABASE_CA_CERT: CA_FALSA }]) {
        eq(cliente(url(host, q), env).connectionParameters.ssl, false, `${q || "(sin parámetros)"} ssl`);
      }
    }
  });
}

// El error no puede llevar la URL (contiene la clave).
function rechaza(u) {
  try { conexionDb(u, {}); } catch (e) {
    eq(/postgres|u:p|ejemplo|renova/.test(e.message), false, `${u}: el mensaje filtra la URL`);
    return;
  }
  throw new Error(`${u}: no lanzó`);
}
await check("URL mal formada: el error no contiene la clave", async () => {
  let error;
  try { conexionDb("postgres://u:clave-secreta@[mal/x", {}); } catch (e) { error = e; }
  eq(error instanceof Error, true, "lanza");
  const todo = JSON.stringify(error, Object.getOwnPropertyNames(error));
  eq(todo.includes("clave-secreta"), false, "filtra la clave");
  eq(error.cause, undefined, "cause");
});
await check("?host= se rechaza, con host público o local", async () => {
  rechaza(url("localhost", "?host=db.ejemplo.com"));
  rechaza(url("db.ejemplo.com", "?host=localhost"));
  rechaza(url("localhost", "?host=localhost"));
});
await check("host codificado con %: se rechaza", async () => {
  rechaza(url("db%2Eejemplo%2Ecom"));
});
await check("sin host, aunque haya PGHOST: se rechaza", async () => {
  const previo = process.env.PGHOST;
  process.env.PGHOST = "db.ejemplo.com";
  try { rechaza("postgres:///db"); } finally {
    if (previo === undefined) delete process.env.PGHOST; else process.env.PGHOST = previo;
  }
});
await check("host numérico o 0x: se rechaza", async () => {
  rechaza(url("134744072"));
  rechaza(url("0x08080808"));
});
await check("localhost?sslmode=no-verify: sin TLS", async () => {
  eq(cliente(url("localhost", "?sslmode=no-verify")).connectionParameters.ssl, false, "ssl");
});
await check("URL de docker-compose: sin TLS", async () => {
  eq(cliente("postgres://u:p@db:5432/x?sslmode=disable").connectionParameters.ssl, false, "ssl");
});

// --- Handshake real ---
const NOMBRE = "db.ejemplo.com";

// Devuelve null si no hay openssl.
function generarCertificados(dir) {
  const ruta = (f) => join(dir, f);
  const openssl = (...args) => execFileSync("openssl", args, { cwd: dir, stdio: ["ignore", "ignore", "pipe"] });
  writeFileSync(ruta("ca.cnf"), "[req]\ndistinguished_name=dn\nx509_extensions=v3\nprompt=no\n[dn]\nCN=CA de prueba\n[v3]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign\nsubjectKeyIdentifier=hash\n");
  writeFileSync(ruta("srv.cnf"), `[req]\ndistinguished_name=dn\nprompt=no\n[dn]\nCN=${NOMBRE}\n`);
  writeFileSync(ruta("ext.cnf"), `basicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName=DNS:${NOMBRE}\nauthorityKeyIdentifier=keyid\n`);
  try {
    openssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-config", "ca.cnf", "-keyout", "ca.key", "-out", "ca.crt");
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
  openssl("req", "-newkey", "rsa:2048", "-nodes", "-config", "srv.cnf", "-keyout", "srv.key", "-out", "srv.csr");
  openssl("x509", "-req", "-in", "srv.csr", "-CA", "ca.crt", "-CAkey", "ca.key", "-CAcreateserial", "-days", "1", "-extfile", "ext.cnf", "-out", "srv.crt");
  return { ca: readFileSync(ruta("ca.crt"), "utf8"), cert: readFileSync(ruta("srv.crt")), key: readFileSync(ruta("srv.key")) };
}

// Usa el ssl efectivo de pg; como pg, pasa el nombre del host como servername.
function saludar(port, nombre, env) {
  const { ssl } = cliente(url(nombre, "?sslmode=no-verify"), env).connectionParameters;
  return new Promise((resolve) => {
    const socket = tls.connect({ ...ssl, host: "127.0.0.1", port, servername: nombre });
    const fin = (r) => { socket.destroy(); resolve(r); };
    socket.setTimeout(5000, () => fin("TIMEOUT"));
    socket.once("secureConnect", () => fin("OK"));
    socket.once("error", (e) => fin(e.code));
  });
}

const dir = mkdtempSync(join(tmpdir(), "renova-tls-"));
let omitido = false;
let servidor;
try {
  const certs = generarCertificados(dir);
  if (!certs) {
    omitido = true;
  } else {
    servidor = tls.createServer({ cert: certs.cert, key: certs.key }, (s) => s.on("error", () => {}).end());
    servidor.on("tlsClientError", () => {});
    await new Promise((r) => servidor.listen(0, "127.0.0.1", r));
    const { port } = servidor.address();
    const env = { DATABASE_CA_CERT: certs.ca.replace(/\r?\n/g, "\\n") };
    await check("handshake sin CA: rechazado", async () => {
      eq(await saludar(port, NOMBRE, {}), "UNABLE_TO_VERIFY_LEAF_SIGNATURE", "resultado");
    });
    await check("handshake con CA (\\n literales) y nombre correcto: conecta", async () => {
      eq(await saludar(port, NOMBRE, env), "OK", "resultado");
    });
    await check("handshake con CA y nombre incorrecto: rechazado", async () => {
      eq(await saludar(port, "otra.ejemplo.com", env), "ERR_TLS_CERT_ALTNAME_INVALID", "resultado");
    });
  }
} catch (e) {
  resultados.push([false, `handshake: preparación -> ${e.message}`]);
} finally {
  servidor?.close();
  rmSync(dir, { recursive: true, force: true });
}

for (const [ok, nombre] of resultados) console.log(ok ? "OK  " : "FALLA", nombre);
if (omitido) console.log("OMITIDA handshake TLS real: no se encontró openssl en el PATH (está disponible en Git Bash).");
const fallos = resultados.filter(([ok]) => !ok).length;
console.log(`\n${resultados.length - fallos}/${resultados.length} pasaron`);
process.exit(fallos ? 1 : 0);
