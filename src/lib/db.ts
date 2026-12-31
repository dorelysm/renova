import { Pool } from "pg";
import { conexionDb } from "../../scripts/lib/db-ssl.mjs";

// Pool único por proceso (también entre recargas en desarrollo).
const g = globalThis as unknown as { __renovaPool?: Pool };

export function db(): Pool {
  if (!g.__renovaPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL no está definida.");
    g.__renovaPool = new Pool({ ...conexionDb(url), max: 5, connectionTimeoutMillis: 10000 });
  }
  return g.__renovaPool;
}
