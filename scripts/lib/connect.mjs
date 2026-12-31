import pg from "pg";
import { conexionDb } from "./db-ssl.mjs";

// Conecta con reintentos (5 intentos, 3 s entre ellos). Devuelve un pg.Client conectado.
export async function conectar(url, { intentos = 5, esperaMs = 3000 } = {}) {
  const conexion = conexionDb(url);
  let ultimo;
  for (let i = 1; i <= intentos; i++) {
    const client = new pg.Client({
      ...conexion,
      connectionTimeoutMillis: 10000,
    });
    try {
      console.log(`Conectando a la base de datos (intento ${i}/${intentos})...`);
      await client.connect();
      return client;
    } catch (err) {
      ultimo = err;
      console.error(`Intento ${i} fallido: ${err.message}`);
      await client.end().catch(() => {});
      if (i < intentos) await new Promise((r) => setTimeout(r, esperaMs));
    }
  }
  throw new Error(`No se pudo conectar tras ${intentos} intentos: ${ultimo?.message}`);
}
