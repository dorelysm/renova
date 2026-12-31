import { NextResponse, connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { ErrorEspecie, datosParaAncla, type PasoAncla } from "@/lib/dominio/especie";
import { ErrorAncla, buildAncla, etiquetaAncla } from "@/lib/stellar/ancla";
import { mensajeSeguro } from "@/lib/errores";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// RS: arma el XDR sin firmar del ancla (etiqueta + hash). La firma ocurre en su wallet (RNF-04).
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const u = await requireRole("rs");
  const { id } = await ctx.params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  const b = await req.json().catch(() => ({}));
  const paso = b?.paso as PasoAncla;
  if (paso !== "validacion" && paso !== "entrega") return NextResponse.json({ error: "Paso no válido." }, { status: 400 });
  try {
    const d = await datosParaAncla(db(), id, paso, { usuarioId: u.id, rol: u.rol === "admin" ? "admin" : "rs" });
    const nombre = etiquetaAncla({ donacionId: id, paso, municipioCodigo: d.municipioCodigo });
    return NextResponse.json({ xdr: await buildAncla(u.wallet, nombre, d.hash), etiqueta: nombre });
  } catch (e) {
    if (e instanceof ErrorEspecie) return NextResponse.json({ error: e.message }, { status: 400 });
    return NextResponse.json({ error: mensajeSeguro("especie/ancla/preparar", e, "Error al preparar el ancla.", ErrorAncla) }, { status: 502 });
  }
}
