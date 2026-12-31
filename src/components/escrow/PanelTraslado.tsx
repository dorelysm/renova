import { tieneEscrowReal, PORCENTAJE_COMISION, usdcExacto } from "@/lib/comision";
import { ErrorCancelacion, disputante, firmanteDelPaso } from "@/lib/dominio/cancelacion";
import { campanaTraslado, hayPendientes, leerTraslado, sincronizarTraslados, type EstadoTraslado } from "@/lib/trustless/traslado";
import TrasladoFondos from "./TrasladoFondos";

const BOTON = { disputar: "Firmar disputa", resolver: "Firmar traslado al Fondo de RS", retirar: "Firmar retiro del sobrante" };
const corta = (w: string) => `${w.slice(0, 6)}…${w.slice(-6)}`;

/** Siguiente paso del traslado de una campaña cancelada y quién lo firma (vistas de RS y del grupo). */
export default async function PanelTraslado({ campanaId, usuario }: { campanaId: string; usuario: { id: string; rol: string; wallet: string } }) {
  const c = await campanaTraslado(campanaId);
  if (!c || c.estado !== "cancelada") return null;
  const marco = (hijos: React.ReactNode) => (
    <section aria-label="Traslado al Fondo de RS" className="mt-4 rounded-lg border border-slate-200 p-4 text-sm text-slate-700">
      <h2 className="text-lg font-semibold text-slate-900">Traslado al Fondo de RS</h2>
      {hijos}
    </section>
  );
  if (!c.escrowId) return marco(<p className="mt-2">La campaña no tiene escrow: no hay fondos que trasladar.</p>);
  if (!tieneEscrowReal(c.escrowId)) return marco(<p className="mt-2">Escrow simulado (dato de ejemplo): no hay fondos reales que trasladar.</p>);

  const esRs = usuario.rol === "rs" || usuario.rol === "admin";
  // La vista de RS registra lo que ya entró en la red y no se alcanzó a guardar.
  if (esRs) await sincronizarTraslados(c).catch((e) => console.error("[traslado] sincronizar:", e instanceof Error ? e.message : String(e)));

  let estado: EstadoTraslado;
  try {
    estado = await leerTraslado(c);
  } catch (e) {
    console.error("[traslado]", e instanceof Error ? e.message : String(e));
    return marco(<p className="mt-2">{e instanceof ErrorCancelacion ? e.message : "No se pudo consultar el escrow ahora. Recarga en unos segundos."}</p>);
  }
  const pendientes = await hayPendientes(c);
  const { paso, roles, fondo, saldoStroops } = estado;
  let puedeFirmar = false;
  if (paso.tipo !== "terminado") {
    try { firmanteDelPaso(paso.tipo, usuario, roles, c.grupoUsuarioId); puedeFirmar = true; } catch { /* le toca a otra persona */ }
  }
  const usdc = (s: bigint) => usdcExacto(Number(s) / 1e7);
  const abre = disputante(roles);

  return marco(
    <>
      <p className="mt-2">Saldo en el escrow: {usdc(saldoStroops)}. Fondo de RS: <span className="font-mono">{corta(fondo)}</span>.</p>
      {paso.tipo === "terminado" ? (
        <p className="mt-2">No queda saldo por trasladar.</p>
      ) : (
        <>
          <p className="mt-2 font-medium">
            {paso.tipo === "disputar" && `Siguiente paso: abrir la disputa del hito ${paso.indice + 1} (no mueve fondos).`}
            {paso.tipo === "resolver" && `Siguiente paso: trasladar ${usdc(paso.montoStroops)} del hito ${paso.indice + 1} al Fondo de RS.`}
            {paso.tipo === "retirar" && `Siguiente paso: trasladar el sobrante, ${usdc(paso.montoStroops)}, al Fondo de RS.`}
          </p>
          <p className="mt-1">
            {paso.tipo !== "disputar" && <>Lo firma RS con la wallet resolutora <span className="font-mono">{corta(roles.disputeResolver)}</span>. El protocolo descuenta aprox. {PORCENTAJE_COMISION} de lo que llega al Fondo.</>}
            {paso.tipo === "disputar" && (abre.esGrupo
              ? <>Lo firma el grupo con la wallet que recibe los fondos <span className="font-mono">{corta(abre.wallet)}</span>.</>
              : <>Lo gestiona RS y se firma con la wallet de disputas <span className="font-mono">{corta(abre.wallet)}</span>: selecciónala en tu extensión de wallet.</>)}
          </p>
        </>
      )}
      {puedeFirmar && paso.tipo !== "terminado" && <TrasladoFondos campanaId={c.id} texto={BOTON[paso.tipo]} />}
      {!puedeFirmar && pendientes && esRs && <TrasladoFondos campanaId={c.id} texto="Revisar en la red" soloRevisar />}
    </>,
  );
}
