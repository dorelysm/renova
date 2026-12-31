/** Formatos de moneda para las páginas públicas: siempre con unidad, para no confundir COP con USDC. */
export const pesos = (n: number | string) => `${Math.round(Number(n)).toLocaleString("es-CO")} COP`;
export const usdc = (n: number) => `${n.toLocaleString("es-CO", { maximumFractionDigits: 2 })} USDC`;
/** Equivalencia aproximada en USDC con la tasa COP por USDC congelada de la campaña; null si no hay tasa. */
export const aUsdc = (cop: number | string, tasa: number | string | null | undefined) => {
  const t = Number(tasa);
  return Number.isFinite(t) && t > 0 ? usdc(Number(cop) / t) : null;
};
/** "X COP (≈ Y USDC)" con la tasa congelada; solo COP si no hay tasa. */
export const copConUsdc = (cop: number | string, tasa: number | string | null | undefined) => {
  const u = aUsdc(cop, tasa);
  return u ? `${pesos(cop)} (≈ ${u})` : pesos(cop);
};
/** "X USDC (≈ Y COP)" con la tasa congelada; solo USDC si no hay tasa. */
export const usdcConCop = (n: number, tasa: number | string | null | undefined) => {
  const t = Number(tasa);
  return Number.isFinite(t) && t > 0 ? `${usdc(n)} (≈ ${pesos(n * t)})` : usdc(n);
};
