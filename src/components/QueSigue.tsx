import Link from "next/link";
import type { Paso } from "@/lib/dominio/siguiente";

/** Próximo paso del rol en su panel (#84, Fase 3). Sin pasos: "todo al día". */
export default function QueSigue({ pasos, vacio = "Todo al día. No tienes nada pendiente por ahora.", className = "mx-auto w-full max-w-3xl px-6 pb-6" }: { pasos: Paso[]; vacio?: string; className?: string }) {
  return (
    <section aria-label="Qué sigue" className={className}>
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5">
        <h2 className="font-display text-lg font-bold text-emerald-900">Qué sigue</h2>
        {pasos.length === 0 ? (
          <p className="mt-2 text-sm text-slate-700">{vacio}</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {pasos.map((p) => (
              <li key={p.href + p.texto}>
                <Link href={p.href} className="flex items-center justify-between gap-3 rounded-lg bg-white px-4 py-3 text-sm font-medium text-slate-800 shadow-sm hover:text-emerald-800 hover:shadow">
                  <span>{p.texto}</span>
                  <span aria-hidden className="shrink-0 text-emerald-700">→</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
