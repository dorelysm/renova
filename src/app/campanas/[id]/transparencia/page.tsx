import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { transparenciaCampana } from "@/lib/dominio/transparencia";
import { ETIQUETA_ESPECIE, especiePublica } from "@/lib/dominio/especie";
import { urlContrato, urlTx } from "@/lib/explorer";
import { PORCENTAJE_COMISION, tieneEscrowReal } from "@/lib/comision";
import Cargando from "@/components/Cargando";
import EnlaceExplorer from "@/components/EnlaceExplorer";
import { textoCop } from "@/lib/cop";
import { usdcConCop } from "@/lib/formato";
import AuditarRed from "@/components/AuditarRed";
import AvisoCancelacion from "@/components/AvisoCancelacion";
import { etiquetaHito } from "@/lib/hitos";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ESTADO_HITO: Record<string, string> = {
  pendiente: "Pendiente",
  evidencia_enviada: "Evidencia en revisión",
  aprobado: "Aprobado",
  liberado: "Fondos liberados",
};
const num = (n: number, m: string) => `${n.toLocaleString("es-CO", { maximumFractionDigits: 2 })} ${m}`;
const fecha = (d: Date) => new Date(d).toLocaleDateString("es-CO");
const Enlace = (p: { valor: string; href: string; children: React.ReactNode }) => (
  <EnlaceExplorer {...p} className="break-all font-mono text-sm text-emerald-700 underline" />
);

async function Contenido({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const t = await transparenciaCampana(db(), id);
  if (!t) notFound();
  const esp = await especiePublica(db(), id);

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
      <Link href={`/campanas/${t.id}`} className="hidden text-sm text-emerald-700 underline sm:inline">← {t.titulo}</Link>
      <h1 className="mt-2 text-3xl font-bold">Transparencia</h1>
      <p className="mt-1 text-slate-600">{t.titulo} · {t.organizacion}</p>
      <p className="mt-2 text-sm text-slate-600">
        Cualquier persona puede auditar esta campaña. Los datos se leen de la base de la plataforma y cada movimiento real enlaza a su transacción en Stellar testnet; los marcados como «Simulado» son datos de ejemplo y no existen en la red.
      </p>

      <AvisoCancelacion t={t} />

      <dl className="mt-6 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 p-4"><dt className="text-sm text-slate-600">Recibido</dt><dd className="text-2xl font-semibold text-emerald-700">{num(t.recibido, "USDC")}</dd>{textoCop(t.recibido, t.tasa) && <dd className="text-sm text-slate-600">{textoCop(t.recibido, t.tasa)}</dd>}</div>
        <div className="rounded-xl border border-slate-200 p-4"><dt className="text-sm text-slate-600">Liberado a hitos</dt><dd className="text-2xl font-semibold">{t.liberado == null ? "—" : num(t.liberado, "USDC")}</dd>{t.liberado != null && t.tasa != null && <dd className="text-sm text-slate-600">{textoCop(t.liberado, t.tasa)}</dd>}</div>
        <div className="rounded-xl border border-slate-200 p-4"><dt className="text-sm text-slate-600">{t.cancelacion ? "Pendiente de trasladar" : "Pendiente por liberar"}</dt><dd className="text-2xl font-semibold">{t.pendiente == null ? "—" : num(t.pendiente, "USDC")}</dd>{t.pendiente != null && t.tasa != null && <dd className="text-sm text-slate-600">{textoCop(t.pendiente, t.tasa)}</dd>}</div>
      </dl>
      {t.liberado == null && <p className="mt-2 text-sm text-slate-600">Esta campaña no tiene tasa COP/USDC congelada; lo liberado y lo pendiente no se pueden calcular en USDC.</p>}

      {t.escrowId && (
        <p className="mt-4 text-sm text-slate-700">
          Escrow (Trustless Work): <Enlace valor={t.escrowId} href={urlContrato(t.escrowId)}>{t.escrowId}</Enlace>
          {t.escrowTxHash && <> · creación: <Enlace valor={t.escrowTxHash} href={urlTx(t.escrowTxHash)}>{t.escrowTxHash.slice(0, 12)}…</Enlace></>}
        </p>
      )}

      <AuditarRed campanaId={t.id} />

      <h2 className="mt-8 text-lg font-semibold">Hitos</h2>
      {tieneEscrowReal(t.escrowId) && (
        <p className="mt-2 text-sm text-slate-600">Al liberar un hito, el protocolo descuenta una comisión de aprox. {PORCENTAJE_COMISION}. El monto exacto se comprueba en «Auditar en la red».</p>
      )}
      <ol className="mt-3 space-y-3">
        {t.hitos.map((h) => (
          <li key={h.orden} className="rounded-lg border border-slate-200 p-4">
            <div className="flex items-start justify-between gap-3">
              <p className="font-medium">{h.orden}. {h.descripcion} <span className="font-normal text-slate-500">· {t.moneda === "USDC" ? usdcConCop(h.monto, t.tasa) : num(h.monto, t.moneda)}</span></p>
              <span className="shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{etiquetaHito(t.estado, h.estado, ESTADO_HITO)}</span>
            </div>
            {h.evidencias.map((e, i) => (
              <p key={i} className="mt-2 text-sm text-slate-600">
                Evidencia aprobada ({fecha(e.fecha)}){e.descripcion ? `: ${e.descripcion}` : ""}
                {e.sha256 && <span className="block break-all font-mono text-xs text-slate-600">SHA-256: {e.sha256}</span>}
              </p>
            ))}
            {h.releaseTxHash && (
              <p className="mt-2 text-sm text-slate-600">
                Liberación{h.liberadoEn ? ` (${fecha(h.liberadoEn)})` : ""}: <Enlace valor={h.releaseTxHash} href={urlTx(h.releaseTxHash)}>{h.releaseTxHash}</Enlace>
              </p>
            )}
          </li>
        ))}
      </ol>

      <h2 className="mt-8 text-lg font-semibold">Aportes recibidos</h2>
      {t.aportes.length === 0 ? (
        <p className="mt-2 text-sm text-slate-600">Aún no hay aportes confirmados.</p>
      ) : (
        <ul className="mt-3 space-y-1 text-sm text-slate-600">
          {t.aportes.map((a) => (
            <li key={a.txHash}>{fecha(a.fecha)} · {usdcConCop(a.monto, t.tasa)} · <Enlace valor={a.txHash} href={urlTx(a.txHash)}>{a.txHash.slice(0, 12)}…</Enlace></li>
          ))}
        </ul>
      )}
      <h2 className="mt-8 text-lg font-semibold">Donaciones en especie</h2>
      {esp.items.length === 0 ? (
        <p className="mt-2 text-sm text-slate-600">Aún no hay donaciones en especie validadas.</p>
      ) : (
        <>
          <p className="mt-2 text-sm text-slate-600">Valor estimado y validado por RS, no verificado en cadena. No se suma a lo recibido en USDC. Total estimado: {num(esp.valorTotal, "COP")}.</p>
          <ul className="mt-3 space-y-3">
            {esp.items.map((i) => {
              const pasos = i.historial.filter((h, k) => k === 0 || h.estado !== i.historial[k - 1].estado);
              return (
                <li key={i.id} className="rounded-lg border border-slate-200 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-medium">{i.descripcion} <span className="font-normal text-slate-500">(cantidad {i.cantidad}{i.categoria ? ` · ${i.categoria}` : ""})</span></p>
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{ETIQUETA_ESPECIE[i.estado]}</span>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">Valor estimado: {num(i.valor, "COP")}{i.municipio ? ` · ${i.municipio}` : ""}</p>
                  <ol className="mt-2 space-y-0.5 border-l-2 border-slate-200 pl-3 text-sm text-slate-600">
                    {pasos.map((h, k) => <li key={k}>{ETIQUETA_ESPECIE[h.estado]} · {fecha(h.fecha)}{h.zona ? ` · ${h.zona}` : ""}</li>)}
                  </ol>
                  {i.anclas.map((a) => (
                    <p key={a.paso} className="mt-2 text-sm text-slate-600">
                      Ancla de {a.paso === "validacion" ? "validación" : "entrega"} en Stellar: <Enlace valor={a.txHash} href={urlTx(a.txHash)}>{a.txHash.slice(0, 12)}…</Enlace>
                      {a.coincide ? " · el hash coincide con este registro" : " · el registro cambió después del ancla"}
                      <span className="block break-all font-mono text-xs text-slate-600">{a.etiqueta} · SHA-256: {a.hash}</span>
                    </p>
                  ))}
                </li>
              );
            })}
          </ul>
        </>
      )}
      <p className="mt-6 text-sm text-slate-600">Por privacidad no se publican nombres de donadores, el lugar exacto de las donaciones en especie ni archivos de evidencia.</p>
    </main>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<Cargando />}><Contenido params={params} /></Suspense>;
}
