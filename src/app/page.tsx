import Link from "next/link";
import { DecoPortada, NumeroHoja } from "@/components/DecoHojas";

const PASOS = [
  { titulo: "Se capacitan y reciben el Sello", detalle: "Las organizaciones completan sus cursos y reciben el Sello Renova, verificable en Stellar." },
  { titulo: "Donas y el dinero queda en escrow", detalle: "Tu aporte en USDC queda retenido en un escrow y solo se libera por hitos." },
  { titulo: "Se libera con evidencia", detalle: "Cada hito se paga cuando hay evidencia aprobada. Todo se puede auditar sin cuenta." },
];

const PORQUE = [
  { titulo: "Donar a ciegas", detalle: "Quien dona a una organización pequeña casi nunca sabe si el dinero llegó ni en qué se usó." },
  { titulo: "Trabajo que no se puede demostrar", detalle: "Los grupos comunitarios hacen mucho, pero no tienen cómo probarlo ante quien podría apoyarlos." },
  { titulo: "Renova ata cada aporte a evidencia", detalle: "El dinero espera en un escrow y solo se libera cuando la fundación aprueba la evidencia de cada hito." },
];

const QUE_HACE = [
  { titulo: "Dinero retenido, no prometido", detalle: "Los aportes quedan en un escrow sobre Stellar, con un pago por hito. Ninguno sale sin evidencia aprobada." },
  { titulo: "Sello Renova verificable", detalle: "Las organizaciones que completan sus cursos reciben un sello que cualquiera puede comprobar en la red, sin cuenta." },
  { titulo: "Transparencia por campaña", detalle: "Cada campaña muestra cuánto entró, cuánto se liberó y con qué evidencia, con enlace a cada transacción." },
  { titulo: "Privacidad por diseño", detalle: "En la cadena solo van wallets, montos y hashes. Nunca datos personales ni claves privadas." },
];

const TUTORIAL = [
  {
    quien: "Si quieres donar",
    cta: { texto: "Ver campañas", href: "/campanas" },
    pasos: [
      "Mira las campañas y elige una; revisa sus hitos y la organización que la lidera.",
      "Ingresa con tu wallet Stellar: firmas un mensaje y no se mueve dinero.",
      "Dona en USDC de prueba. Tu aporte queda en el escrow de esa campaña.",
      "Sigue en la página de transparencia cómo se libera cada hito y descarga tu certificado.",
    ],
  },
  {
    quien: "Si eres una organización",
    cta: { texto: "Registrarme", href: "/registro" },
    pasos: [
      "Regístrate con tu wallet y completa los cursos de fortalecimiento con la fundación.",
      "Activa tu Sello Renova cuando la fundación te habilite.",
      "Crea tu campaña con meta, presupuesto, entregables e hitos, y envíala a revisión.",
      "Cuando la publiquen, sube la evidencia de cada hito para que se libere el pago.",
    ],
  },
  {
    quien: "Si solo quieres comprobar",
    cta: { texto: "Verificar un sello", href: "/verificar" },
    pasos: [
      "Pega la wallet de una organización en Verificar: se consulta la red Stellar, no nuestra base de datos.",
      "Abre cualquier campaña y entra a su transparencia para ver lo recibido, lo liberado y las evidencias.",
      "No necesitas cuenta para nada de esto.",
    ],
  },
];

// Cifras de la presentación institucional de Reciclando Sonrisas (no son datos de esta plataforma).
const IMPACTO = [
  { n: "196", t: "estrategias y actividades realizadas" },
  { n: "9.220", t: "beneficios acumulados" },
  { n: "1.411", t: "voluntarios movilizados" },
  { n: "20.159", t: "kilogramos de residuos gestionados" },
  { n: "1.905", t: "árboles sembrados" },
];

export default function Home() {
  return (
    <main className="flex-1">
      <section className="relative overflow-hidden bg-gradient-to-br from-[#f8faf3] to-[#e6ecde]">
        <DecoPortada />
        <div className="relative mx-auto w-full max-w-4xl px-6 pb-24 pt-20 text-center sm:pt-24">
          <p className="text-sm font-semibold uppercase tracking-widest text-emerald-900">Un programa de Reciclando Sonrisas</p>
          <h1 className="mt-3 text-6xl font-bold sm:text-7xl">Renova</h1>
          <p className="mx-auto mt-4 max-w-2xl font-display text-2xl sm:text-3xl">De la capacitación al financiamiento.</p>
          <p className="mx-auto mt-4 max-w-2xl text-lg">
            Donaciones protegidas en un escrow y verificables sobre Stellar: cada peso se puede seguir hasta lo que financió.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/campanas" className="rounded-full bg-emerald-700 px-6 py-3 font-semibold text-white hover:bg-emerald-800">Ver campañas</Link>
            <Link href="/verificar" className="rounded-full border-2 border-foreground bg-white/75 px-6 py-3 font-semibold text-foreground hover:bg-white">Verificar un sello</Link>
          </div>
        </div>
        <svg aria-hidden="true" viewBox="0 0 1440 90" preserveAspectRatio="none" className="absolute bottom-0 left-0 h-14 w-full text-[var(--background)] sm:h-20" fill="currentColor">
          <path d="M0 50 C 240 100 480 100 720 60 C 960 20 1200 10 1440 55 L1440 90 L0 90 Z" />
        </svg>
      </section>

      <div className="mx-auto w-full max-w-4xl px-6 pb-4">
        <h2 className="mt-10 text-2xl font-semibold text-emerald-900">Por qué lo hacemos</h2>
        <p className="mt-1 max-w-2xl text-slate-700">Es un problema de confianza, y se resuelve con pruebas, no con promesas.</p>
        <ul className="mt-4 grid gap-4 sm:grid-cols-3">
          {PORQUE.map((x) => (
            <li key={x.titulo} className="rounded-2xl border border-emerald-200 bg-white p-5">
              <p className="font-display text-lg font-semibold text-emerald-900">{x.titulo}</p>
              <p className="mt-1 text-sm text-slate-700">{x.detalle}</p>
            </li>
          ))}
        </ul>

        <h2 className="mt-14 text-2xl font-semibold text-emerald-900">Cómo funciona</h2>
        <ol className="mt-4 grid gap-4 sm:grid-cols-3">
          {PASOS.map((p, i) => (
            <li key={p.titulo} className="p-2">
              <NumeroHoja n={i + 1} />
              <p className="mt-3 font-display text-lg font-semibold text-emerald-900">{p.titulo}</p>
              <p className="mt-1 text-sm text-slate-700">{p.detalle}</p>
            </li>
          ))}
        </ol>

        <h2 className="mt-14 text-2xl font-semibold text-emerald-900">Qué hace Renova</h2>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2">
          {QUE_HACE.map((x) => (
            <li key={x.titulo} className="rounded-2xl bg-emerald-100/70 p-5">
              <p className="font-display text-lg font-semibold text-emerald-900">{x.titulo}</p>
              <p className="mt-1 text-sm text-slate-700">{x.detalle}</p>
            </li>
          ))}
        </ul>

        <h2 className="mt-14 text-2xl font-semibold text-emerald-900">El trabajo de Reciclando Sonrisas</h2>
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {IMPACTO.map((x) => (
            <div key={x.t} className="rounded-2xl border border-emerald-200 bg-white p-4 text-center">
              <dt className="font-display text-3xl font-bold text-emerald-600">{x.n}</dt>
              <dd className="mt-1 text-xs text-slate-600">{x.t}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-xs text-slate-500">Cifras de la presentación institucional de la fundación.</p>

        <h2 className="mt-14 text-2xl font-semibold text-emerald-900">Cómo usar Renova</h2>
        <p className="mt-1 text-sm text-slate-600">Todo corre en la red de pruebas de Stellar, con USDC de prueba. Elige lo que quieres hacer:</p>
        <ul className="mt-4 grid gap-4 md:grid-cols-3">
          {TUTORIAL.map((t) => (
            <li key={t.quien} className="flex flex-col rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm">
              <h3 className="font-display text-lg font-semibold text-emerald-900">{t.quien}</h3>
              <ol className="mt-3 flex-1 space-y-3 text-sm text-slate-700">
                {t.pasos.map((p, i) => (
                  <li key={p} className="flex gap-3">
                    <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-800">{i + 1}</span>
                    <span>{p}</span>
                  </li>
                ))}
              </ol>
              <Link href={t.cta.href} className="mt-5 rounded-full bg-emerald-700 px-4 py-2 text-center text-sm font-semibold text-white hover:bg-emerald-800">{t.cta.texto}</Link>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
