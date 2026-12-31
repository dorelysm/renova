import { Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import CopiarEnlace from "@/components/habilitacion/CopiarEnlace";
import { requireRole } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { grupoDeUsuario, selloDeGrupo } from "@/lib/dominio/habilitacion";
import { tieneTrustline } from "@/lib/dominio/habilitacion-stellar";
import { ErrorSello, ASSET_CODE, explorerUrl, getIssuer, verificarSello } from "@/lib/stellar/sello";
import ActivarSello from "@/components/habilitacion/ActivarSello";
import ImprimirBoton from "@/components/habilitacion/ImprimirBoton";
import { mensajeSeguro } from "@/lib/errores";

const ETIQUETA: Record<string, string> = {
  en_formacion: "En formación",
  listo: "Listo para habilitación",
  habilitado: "Habilitado",
  revocado: "Revocado",
};

function Marco({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-16">{children}</main>;
}

async function Contenido() {
  const u = await requireRole("grupo");
  const g = await grupoDeUsuario(db(), u.id);
  if (!g) {
    return <Marco><h1 className="text-3xl font-bold">Sello Renova</h1><p className="mt-4 text-slate-600">No tienes un grupo registrado.</p></Marco>;
  }
  const estado = g.estado_habilitacion;
  const sello = estado === "habilitado" ? await selloDeGrupo(db(), g.id) : null;
  let issuer = "";
  let error: string | null = null;
  let vigente = false;
  let trustline = false;
  try {
    issuer = getIssuer();
    if (estado === "listo" || estado === "habilitado") {
      trustline = await tieneTrustline(u.wallet, issuer);
      // Se verifica contra el emisor con que se emitió el sello, que puede no ser el actual.
      if (estado === "habilitado") vigente = (await verificarSello(u.wallet, sello?.emisor ?? issuer)).vigente;
    }
  } catch (e) {
    error = mensajeSeguro("grupo/sello", e, "No se pudo consultar la red Stellar.", ErrorSello);
  }

  if (vigente) {
    const base = process.env.NEXT_PUBLIC_BASE_URL?.replace(/\/$/, "");
    let origen = base;
    if (!origen) {
      const h = await headers();
      const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
      const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
      origen = `${proto}://${host}`;
    }
    const enlace = `${origen}/verificar?wallet=${u.wallet}`;
    return (
      <Marco>
        <style>{`@media print { @page { size: A4 landscape; margin: 12mm; } header, footer, nav { display: none !important; } main { max-width: none !important; padding: 0 !important; } }`}</style>
        <section className="rounded-xl border-4 border-double border-emerald-700 p-8 text-center print:break-inside-avoid">
          <p className="text-sm uppercase tracking-widest text-slate-500">Certificado</p>
          <h1 className="mt-2 text-3xl font-bold text-emerald-700">Sello Renova vigente</h1>
          <p className="mt-6 text-xl font-semibold">{g.nombre_organizacion}</p>
          <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-left text-sm">
            <dt className="text-slate-500">Activo</dt><dd>{sello?.asset_code ?? ASSET_CODE}</dd>
            <dt className="text-slate-500">Emisor</dt><dd className="break-all font-mono">{sello?.emisor ?? issuer}</dd>
            <dt className="text-slate-500">Wallet del grupo</dt><dd className="break-all font-mono">{u.wallet}</dd>
            {sello?.tx_hash && (<><dt className="text-slate-500">Transacción</dt><dd className="break-all font-mono">{sello.tx_hash}</dd></>)}
            {g.aprobado_en && (<><dt className="text-slate-500">Aprobado</dt><dd>{new Date(g.aprobado_en).toLocaleDateString("es-CO")}</dd></>)}
            <dt className="text-slate-500">Red</dt><dd>Stellar testnet</dd>
          </dl>
          <p className="mt-6 text-xs text-slate-500">Verifica este sello en /verificar?wallet={u.wallet}</p>
        </section>
        <div className="mt-6 rounded-lg border border-slate-200 p-4 print:hidden">
          <p className="text-sm font-medium">Enlace público para compartir</p>
          <p className="mt-1 break-all font-mono text-xs text-slate-600">{enlace}</p>
          <div className="mt-2"><CopiarEnlace url={enlace} /></div>
        </div>
        {sello && issuer && sello.emisor !== issuer && (
          <div className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-4 print:hidden">
            <p className="text-sm font-medium text-amber-900">Tu sello lo emitió una wallet anterior de Reciclando Sonrisas</p>
            {trustline ? (
              <p className="mt-1 text-sm text-amber-900">Ya activaste el emisor actual. RS puede reemitir tu sello con él.</p>
            ) : (
              <>
                <p className="mt-1 text-sm text-amber-900">Sigue vigente. Para que RS lo reemita con el emisor actual, activa primero tu sello con él.</p>
                <div className="mt-3"><ActivarSello /></div>
              </>
            )}
          </div>
        )}
        <div className="mt-6 flex flex-wrap items-center gap-4 print:hidden">
          <ImprimirBoton />
          <a href={`/verificar?wallet=${u.wallet}`} className="text-emerald-700 underline">Verificar públicamente</a>
          <a href={explorerUrl(u.wallet)} target="_blank" rel="noopener noreferrer" className="text-emerald-700 underline">Ver en Stellar Expert</a>
        </div>
      </Marco>
    );
  }

  return (
    <Marco>
      <h1 className="text-3xl font-bold">Sello Renova</h1>
      <p className="mt-2 text-slate-600">Estado de habilitación: <strong>{ETIQUETA[estado] ?? estado}</strong></p>
      {error && <p className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">{error}</p>}
      {estado === "en_formacion" && (
        <div className="mt-6 rounded-lg border border-slate-200 p-4">
          <p className="text-slate-700">Completa tu formación para solicitar el sello. Cuando Reciclando Sonrisas marque tu último curso, podrás activarlo aquí.</p>
          <Link href="/grupo/progreso" className="mt-3 inline-block rounded-lg border border-emerald-700 px-4 py-2 text-sm font-medium text-emerald-800 hover:bg-emerald-50">Ver mi progreso de formación</Link>
        </div>
      )}
      {(estado === "listo" || estado === "habilitado") && !trustline && !error && (
        <div className="mt-6">
          <p className="mb-3 text-slate-600">Activa tu sello firmando con tu wallet. Es gratuito y no entrega claves a la plataforma.</p>
          <ActivarSello />
        </div>
      )}
      {estado === "listo" && trustline && <p className="mt-6 text-slate-600">Sello activado. Esperando la aprobación de RS.</p>}
      {estado === "habilitado" && trustline && !error && <p className="mt-6 text-slate-600">Tu sello aún no figura vigente en la red. Contacta a RS.</p>}
      {estado === "revocado" && <p className="mt-6 rounded-lg border border-red-200 bg-red-50 p-4 font-semibold text-red-700">Sello revocado. Tu organización no puede crear campañas nuevas.</p>}
    </Marco>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<Marco><h1 className="text-3xl font-bold">Sello Renova</h1></Marco>}>
      <Contenido />
    </Suspense>
  );
}
