import { PREFIJO_SIMULADO } from "@/lib/dominio/auditoria";

/** Enlace a stellar.expert; los datos de ejemplo (SIMULADO-) no existen en la red y no se enlazan. */
export default function EnlaceExplorer({ valor, href, className, children }: { valor: string; href: string; className: string; children: React.ReactNode }) {
  if (valor.startsWith(PREFIJO_SIMULADO)) return <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">Simulado</span>;
  return <a className={className} href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
}
