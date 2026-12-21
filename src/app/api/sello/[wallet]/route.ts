import { connection } from "next/server";
import { ipDe, permitirPeticion } from "@/lib/auth/seguridad";
import { db } from "@/lib/db";
import { emisorDeSello } from "@/lib/dominio/habilitacion";
import { esWalletValida, verificarSello, type ResultadoSello } from "@/lib/stellar/sello";

// Verificación pública del Sello Renova: solo datos públicos de la cadena.
// Caché en memoria de 20 s por wallet (menos carga sobre Horizon) y límite de peticiones por IP.
const TTL_MS = 20_000;
const cache = new Map<string, { hasta: number; datos: ResultadoSello }>();

export async function GET(req: Request, ctx: { params: Promise<{ wallet: string }> }) {
  await connection();
  const { wallet } = await ctx.params;
  if (!esWalletValida(wallet)) {
    return Response.json({ error: "Wallet inválida: debe empezar con G y tener 56 caracteres." }, { status: 400 });
  }
  const permitido = await permitirPeticion(db(), `sello:${ipDe(req.headers)}`, 30, 60).catch((e) => {
    console.error("[limite] sello:", e instanceof Error ? e.message : e);
    return true;
  });
  if (!permitido) return Response.json({ error: "Demasiadas consultas. Espera un minuto." }, { status: 429, headers: { "Retry-After": "60" } });

  const hit = cache.get(wallet);
  if (hit && hit.hasta > Date.now()) return Response.json(hit.datos);
  try {
    // Se verifica contra el emisor con que se emitió el sello (puede no ser el actual si se cambió la wallet emisora).
    const emisor = await emisorDeSello(db(), wallet).catch(() => null);
    const datos = await verificarSello(wallet, emisor ?? undefined);
    if (cache.size > 500) cache.clear();
    cache.set(wallet, { hasta: Date.now() + TTL_MS, datos });
    return Response.json(datos);
  } catch (e) {
    console.error("[sello] no se pudo verificar:", e instanceof Error ? e.message : e);
    return Response.json({ error: "No se pudo verificar el sello ahora. Intenta de nuevo." }, { status: 502 });
  }
}
