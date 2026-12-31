import { Suspense } from "react";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { emisorDeSello, selloPublicoPorWallet } from "@/lib/dominio/habilitacion";
import { ErrorSello, esWalletValida, verificarSello, type ResultadoSello } from "@/lib/stellar/sello";
import { mensajeSeguro } from "@/lib/errores";

type SP = Promise<{ wallet?: string | string[] }>;

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<main className="mx-auto w-full max-w-2xl flex-1 px-6 py-16"><h1 className="text-3xl font-bold">Verificar Sello Renova</h1></main>}>
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}

async function Contenido({ searchParams }: { searchParams: SP }) {
  await connection();
  const sp = await searchParams;
  const raw = Array.isArray(sp.wallet) ? sp.wallet[0] : sp.wallet;
  const wallet = (raw ?? "").trim();

  let resultado: ResultadoSello | null = null;
  let error: string | null = null;
  if (wallet) {
    if (!esWalletValida(wallet)) {
      error = "La wallet debe empezar con G y tener 56 caracteres (letras A-Z y números 2-7).";
    } else {
      try {
        const emisor = await emisorDeSello(db(), wallet).catch(() => null); // el del sello, no necesariamente el actual
        resultado = await verificarSello(wallet, emisor ?? undefined);
      } catch (e) {
        error = mensajeSeguro("verificar", e, "No se pudo verificar el sello.", ErrorSello);
      }
    }
  }

  let publico: Awaited<ReturnType<typeof selloPublicoPorWallet>> = null;
  if (resultado) {
    try {
      publico = await selloPublicoPorWallet(db(), wallet);
    } catch {
      publico = null; // sin BD: se muestra solo la verificación en cadena
    }
  }

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-16">
      <h1 className="text-3xl font-bold">Verificar Sello Renova</h1>
      <p className="mt-2 text-slate-600">Comprueba en la red Stellar si una organización tiene un Sello Renova vigente.</p>
      <label htmlFor="wallet" className="mt-6 block text-sm font-medium">Wallet de la organización</label>

      <form method="get" className="mt-2 flex flex-col gap-3 sm:flex-row">
        <input
          id="wallet"
          name="wallet"
          defaultValue={wallet}
          required
          minLength={56}
          maxLength={56}
          pattern="G[A-Z2-7]{55}"
          placeholder="Wallet del grupo (G...)"
          aria-label="Wallet del grupo"
          className="flex-1 rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
        />
        <button className="rounded-lg bg-emerald-700 px-5 py-2.5 font-medium text-white hover:bg-emerald-800">Verificar</button>
      </form>

      {!wallet && process.env.SEED_GRUPO2_WALLET && (
        <p className="mt-3 text-sm text-slate-600">
          ¿Quieres ver un ejemplo?{" "}
          <a className="text-emerald-700 underline" href={`/verificar?wallet=${encodeURIComponent(process.env.SEED_GRUPO2_WALLET)}`}>Verificar la organización demo (Ritmo y Reciclaje)</a>
        </p>
      )}

      {error && <p className="mt-6 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">{error}</p>}

      {resultado && (
        <section className="mt-6 rounded-xl border border-slate-200 p-6">
          <p className={`text-2xl font-bold ${resultado.vigente ? "text-emerald-700" : "text-red-700"}`}>
            {resultado.vigente ? "VIGENTE" : "NO VIGENTE"}
          </p>
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-slate-500">Activo</dt>
            <dd>{resultado.asset}</dd>
            <dt className="text-slate-500">Saldo</dt>
            <dd>{resultado.balance}</dd>
            <dt className="text-slate-500">Autorizado</dt>
            <dd>{resultado.autorizado ? "Sí" : "No"}</dd>
            <dt className="text-slate-500">Emisor</dt>
            <dd className="break-all font-mono">{resultado.issuer}</dd>
            <dt className="text-slate-500">Red</dt>
            <dd>{resultado.network}</dd>
            {publico && (
              <>
                <dt className="text-slate-500">Organización</dt>
                <dd>{publico.nombre}</dd>
                <dt className="text-slate-500">Habilitación</dt>
                <dd>{new Date(publico.fecha).toLocaleDateString("es-CO")}</dd>
                {publico.txHash && (
                  <>
                    <dt className="text-slate-500">Transacción</dt>
                    <dd className="break-all font-mono">
                      <a href={`https://stellar.expert/explorer/testnet/tx/${publico.txHash}`} target="_blank" rel="noopener noreferrer" className="text-emerald-700 underline">
                        {publico.txHash}
                      </a>
                    </dd>
                  </>
                )}
              </>
            )}
          </dl>
          {publico?.estado === "revocado" && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              <p className="font-semibold">
                Sello revocado{publico.fechaRevocacion ? ` el ${new Date(publico.fechaRevocacion).toLocaleDateString("es-CO")}` : ""}
              </p>
              {publico.revocacionTxHash && (
                <p className="mt-1 break-all">
                  Transacción de revocación:{" "}
                  <a href={`https://stellar.expert/explorer/testnet/tx/${publico.revocacionTxHash}`} target="_blank" rel="noopener noreferrer" className="font-mono underline">
                    {publico.revocacionTxHash}
                  </a>
                </p>
              )}
            </div>
          )}
          <a href={resultado.explorerUrl} target="_blank" rel="noopener noreferrer" className="mt-4 inline-block text-emerald-700 underline">
            Ver en Stellar Expert
          </a>
        </section>
      )}
    </main>
  );
}
