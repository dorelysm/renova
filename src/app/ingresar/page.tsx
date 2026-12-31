import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { clavePollar } from "@/lib/pollar";
import { USDC_EMISOR } from "@/lib/dominio/auditoria";
import ConectarWallet from "@/components/auth/ConectarWallet";
import IngresoPollar from "@/components/auth/pollar/IngresoPollar";

// Se lee en cada petición: la llave de Pollar es de tiempo de ejecución.
async function AvisoSinInstalar() {
  await connection();
  if (!clavePollar()) return null;
  return <p className="mt-1">Si eres donante, con «Entrar con Google o correo» no necesitas instalar nada.</p>;
}

export default function Page() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-16">
      <Link href="/" className="text-sm text-emerald-700 hover:underline">← Inicio</Link>
      <h1 className="mt-4 text-3xl font-bold">Ingresar</h1>
      <p className="mt-2 text-slate-600">
        Ingresa firmando un mensaje con tu wallet Stellar (red de pruebas) para comprobar que la controlas. No se envía ninguna transacción ni se mueve dinero.
      </p>
      <div className="mt-8 flex flex-wrap items-start gap-4">
        <ConectarWallet />
        <IngresoPollar />
      </div>
      <aside className="mt-8 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
        <p className="font-medium">¿No tienes wallet?</p>
        <Suspense>
          <AvisoSinInstalar />
        </Suspense>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>Instala una wallet compatible con Stellar (por ejemplo Freighter o xBull).</li>
          <li>Cámbiala a la red de pruebas, <strong>Testnet</strong>.</li>
          <li>Carga tu cuenta con XLM de prueba (la opción «Friendbot» de la wallet).</li>
          <li>Para donar, agrega la línea de confianza (trustline) de USDC, con emisor <span className="break-all font-mono text-xs">{USDC_EMISOR}</span>.</li>
          <li>Pide USDC de prueba en <a href="https://faucet.circle.com" target="_blank" rel="noopener noreferrer" className="text-emerald-700 underline">faucet.circle.com</a>, eligiendo Stellar Testnet.</li>
        </ol>
        <p className="mt-2">Luego vuelve a pulsar «Conectar wallet». Renova nunca ve tu clave privada.</p>
      </aside>
    </main>
  );
}
