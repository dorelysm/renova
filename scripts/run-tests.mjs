// Ejecuta todas las pruebas scripts/test-*.mjs, una a una. Uso: npm test
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Usan la testnet real (red, cuentas y fondos de prueba): se ejecutan a mano.
const TESTNET = ["test-stellar.mjs", "test-habilitacion-stellar.mjs", "test-ancla-testnet.mjs"];

const raiz = fileURLToPath(new URL("..", import.meta.url));
// Sin las variables de base de datos ni de Railway: las pruebas nunca tocan una base real.
const env = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !/^(DATABASE_URL|DATABASE_CA_CERT|RAILWAY_.*)$/i.test(k)),
);

const todas = readdirSync(new URL(".", import.meta.url)).filter((f) => /^test-.*\.mjs$/.test(f)).sort();
for (const f of todas.filter((f) => TESTNET.includes(f))) console.log(`SKIP ${f} (testnet)`);

const pruebas = todas.filter((f) => !TESTNET.includes(f));
let fallos = 0;
for (const f of pruebas) {
  const inicio = Date.now();
  const r = spawnSync(process.execPath, [`scripts/${f}`], {
    cwd: raiz,
    env,
    encoding: "utf8",
    timeout: 5 * 60 * 1000,
    maxBuffer: 64 * 1024 * 1024,
  });
  const ok = r.status === 0 && !r.error && !r.signal;
  console.log(`${ok ? "OK  " : "FAIL"} ${f} (${((Date.now() - inicio) / 1000).toFixed(1)}s)`);
  if (ok) continue;
  fallos++;
  console.log([r.stdout, r.stderr, r.error?.message, r.signal && `señal: ${r.signal}`].filter(Boolean).join("\n"));
}

console.log(`\n${pruebas.length - fallos}/${pruebas.length} correctas, ${fallos} con fallos.`);
if (fallos) process.exitCode = 1;
