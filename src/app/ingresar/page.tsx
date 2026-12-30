import Link from "next/link";
import ConectarWallet from "@/components/auth/ConectarWallet";
import IngresoPollar from "@/components/auth/pollar/IngresoPollar";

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
        <p className="mt-1">Si eres donante y ves el botón «Entrar con Google o correo», no necesitas instalar nada. Si no, instala una wallet compatible con Stellar (por ejemplo Freighter o xBull), cámbiala a <strong>Testnet</strong> y vuelve a pulsar «Conectar wallet». Renova nunca ve tu clave privada.</p>
      </aside>
    </main>
  );
}
