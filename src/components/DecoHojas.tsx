import type { ReactNode } from "react";

const HOJA = "M0 0C20 -27 72 -27 100 0C72 27 20 27 0 0Z";
const VENAS = "M2 0H90M28 0L52 -11M28 0L52 11M52 0L74 -8M52 0L74 8";

function Hoja({ x, y, r, s, fill, vena = "rgba(255,255,255,.4)" }: { x: number; y: number; r: number; s: number; fill: string; vena?: string }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${r}) scale(${s})`}>
      <path d={HOJA} fill={fill} />
      <path d={VENAS} stroke={vena} strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </g>
  );
}

function Rama({ x, y, ang, largo, n, s, c1, c2, curva = 0, tallo }: { x: number; y: number; ang: number; largo: number; n: number; s: number; c1: string; c2: string; curva?: number; tallo: string }) {
  let px = x;
  let py = y;
  let a = ang;
  const paso = largo / n;
  let d = `M${x} ${y}`;
  const hojas: ReactNode[] = [];
  for (let i = 0; i < n; i++) {
    a += curva;
    px += Math.cos((a * Math.PI) / 180) * paso;
    py += Math.sin((a * Math.PI) / 180) * paso;
    d += ` L${px.toFixed(1)} ${py.toFixed(1)}`;
    hojas.push(<Hoja key={i} x={+px.toFixed(1)} y={+py.toFixed(1)} r={a + (i % 2 ? 48 : -48)} s={s * (1 - i / (n * 1.7))} fill={i % 3 === 0 ? c2 : c1} />);
  }
  hojas.push(<Hoja key="fin" x={+px.toFixed(1)} y={+py.toFixed(1)} r={a} s={s * 0.55} fill={c2} />);
  return (
    <g>
      <path d={d} stroke={tallo} strokeWidth="3" fill="none" strokeLinejoin="round" strokeLinecap="round" />
      {hojas}
    </g>
  );
}

const V = "#276c2c";

function Recicla({ x, y, s }: { x: number; y: number; s: number }) {
  const R = 30;
  const rad = (d: number) => (d * Math.PI) / 180;
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      {[0, 1, 2].map((k) => {
        const a0 = k * 120 - 78;
        const a1 = k * 120 + 2;
        const p0 = [R * Math.cos(rad(a0)), R * Math.sin(rad(a0))];
        const p1 = [R * Math.cos(rad(a1)), R * Math.sin(rad(a1))];
        const tx = -Math.sin(rad(a1));
        const ty = Math.cos(rad(a1));
        const nx = Math.cos(rad(a1));
        const ny = Math.sin(rad(a1));
        const f = (n: number) => n.toFixed(1);
        return (
          <g key={k}>
            <path d={`M${f(p0[0])} ${f(p0[1])} A${R} ${R} 0 0 1 ${f(p1[0])} ${f(p1[1])}`} stroke={V} strokeWidth="7" fill="none" strokeLinecap="round" />
            <path d={`M${f(p1[0] + tx * 13)} ${f(p1[1] + ty * 13)} L${f(p1[0] + nx * 10)} ${f(p1[1] + ny * 10)} L${f(p1[0] - nx * 10)} ${f(p1[1] - ny * 10)}Z`} fill={V} />
          </g>
        );
      })}
    </g>
  );
}

function Gota({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M0 -30C15 -8 22 3 22 13A22 22 0 0 1 -22 13C-22 3 -15 -8 0 -30Z" fill="#78bd5e" />
      <path d="M-10 10Q-10 18 -3 21" stroke="rgba(255,255,255,.7)" strokeWidth="3.5" fill="none" strokeLinecap="round" />
    </g>
  );
}

function Brote({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-22 0H22M0 0V-26" stroke={V} strokeWidth="5" strokeLinecap="round" />
      <Hoja x={0} y={-24} r={-150} s={0.42} fill="#78bd5e" />
      <Hoja x={0} y={-24} r={-30} s={0.42} fill={V} />
    </g>
  );
}

function Sonrisa({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <circle r="28" fill="none" stroke={V} strokeWidth="5" />
      <circle cx="-10" cy="-7" r="3.6" fill={V} />
      <circle cx="10" cy="-7" r="3.6" fill={V} />
      <path d="M-14 6Q0 22 14 6" stroke={V} strokeWidth="5" fill="none" strokeLinecap="round" />
      <Hoja x={6} y={-27} r={-60} s={0.38} fill="#78bd5e" />
    </g>
  );
}

const base = "pointer-events-none absolute";

/** Decoración de la portada: ramas en dos esquinas y símbolos ecológicos en los espacios libres. */
export function DecoPortada() {
  return (
    <div aria-hidden="true">
      <svg viewBox="0 0 440 150" className={`${base} right-0 top-0 w-48 sm:w-80 lg:w-[28rem]`}>
        <Rama x={455} y={-6} ang={174} largo={330} n={6} s={1.05} c1="#78bd5e" c2="#a4d279" curva={-1} tallo="#358434" />
        <Rama x={440} y={30} ang={110} largo={90} n={2} s={0.7} c1="#a4d279" c2="#c5e4be" curva={3} tallo="#78bd5e" />
      </svg>
      <svg viewBox="0 0 400 150" className={`${base} bottom-0 left-0 w-44 sm:w-72 lg:w-96`}>
        <Rama x={-10} y={160} ang={-8} largo={330} n={6} s={1.05} c1="#276c2c" c2="#4fa142" curva={3} tallo="#1c541d" />
        <Rama x={-10} y={140} ang={-60} largo={100} n={2} s={0.8} c1="#358434" c2="#78bd5e" tallo="#276c2c" />
      </svg>
      <svg viewBox="0 0 170 80" className={`${base} left-4 top-5 hidden w-40 sm:block lg:left-10`}>
        <Recicla x={42} y={42} s={0.95} />
        <Gota x={125} y={46} s={0.8} />
      </svg>
      <svg viewBox="0 0 170 80" className={`${base} bottom-5 right-4 hidden w-40 sm:block lg:right-10`}>
        <Brote x={40} y={66} s={0.95} />
        <Sonrisa x={125} y={44} s={0.9} />
      </svg>
    </div>
  );
}

/** Número grande con una hoja, para los pasos de «Cómo funciona». */
export function NumeroHoja({ n }: { n: number }) {
  return (
    <span aria-hidden="true" className="flex items-start gap-1">
      <span className="font-display text-5xl font-bold leading-none text-emerald-700">{n}</span>
      <svg viewBox="-4 -20 70 40" className="h-7 w-7">
        <g transform="rotate(-35)">
          <path d={HOJA} fill="#78bd5e" transform="scale(.62)" />
        </g>
      </svg>
    </span>
  );
}
