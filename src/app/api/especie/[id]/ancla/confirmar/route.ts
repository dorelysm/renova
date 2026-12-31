import { NextResponse, connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { conConexion } from "@/lib/dominio/campanas-db";
import { db } from "@/lib/db";
import { ErrorEspecie, datosParaAncla, registrarAncla, type PasoAncla } from "@/lib/dominio/especie";
import { ErrorAncla, etiquetaReciente, validarXdrAncla } from "@/lib/stellar/ancla";
import { ErrorSello, enviarTransaccion } from "@/lib/stellar/sello";
import { mensajeSeguro } from "@/lib/errores";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// RS: recibe el XDR firmado, lo valida (una sola operación manageData con etiqueta y hash correctos), lo envía y guarda el hash.
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const u = await requireRole("rs");
  const { id } = await ctx.params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  const b = await req.json().catch(() => ({}));
  const paso = b?.paso as PasoAncla;
  if (paso !== "validacion" && paso !== "entrega") return NextResponse.json({ error: "Paso no válido." }, { status: 400 });
  const actor = { usuarioId: u.id, rol: (u.rol === "admin" ? "admin" : "rs") as "admin" | "rs" };
  try {
    const firmado = validarXdrAncla(b?.xdr, u.wallet);
    if (!etiquetaReciente(firmado.nombre)) throw new ErrorEspecie("La transacción venció. Vuelve a prepararla.");
    const esperado = await datosParaAncla(db(), id, paso, actor); // también rechaza si ya hay ancla
    if (firmado.hashHex !== esperado.hash) throw new ErrorEspecie("El hash firmado no coincide con el registro actual. Vuelve a prepararla.");
    const r = await enviarTransaccion(b.xdr);
    await conConexion((c) => registrarAncla(c, id, paso, { etiqueta: firmado.nombre, hash: firmado.hashHex, txHash: r.hash }, actor));
    return NextResponse.json({ ok: true, hash: r.hash });
  } catch (e) {
    return NextResponse.json({ error: mensajeSeguro("especie/ancla/confirmar", e, "Error al anclar.", ErrorEspecie, ErrorAncla, ErrorSello) }, { status: 400 });
  }
}
