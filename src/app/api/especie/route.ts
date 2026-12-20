import { NextResponse, connection } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { conConexion } from "@/lib/dominio/campanas-db";
import { ErrorEspecie, registrarDonacionEspecie } from "@/lib/dominio/especie";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const txt = (v: unknown) => (typeof v === "string" ? v : undefined);

// Donador verificado: registra una donación en especie (RF-51).
export async function POST(req: Request) {
  await connection();
  const u = await requireRole("donador");
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 }); }
  if (typeof b.campanaId !== "string" || !UUID.test(b.campanaId)) return NextResponse.json({ error: "Campaña inválida." }, { status: 400 });
  if (b.necesidadId != null && b.necesidadId !== "" && (typeof b.necesidadId !== "string" || !UUID.test(b.necesidadId))) return NextResponse.json({ error: "Necesidad inválida." }, { status: 400 });
  const valor = Number(b.valorEstimado);
  const cantidad = b.cantidad === "" || b.cantidad == null ? undefined : Number(b.cantidad);
  try {
    const id = await conConexion((c) => registrarDonacionEspecie(c, u.id, {
      campanaId: b.campanaId as string,
      descripcion: txt(b.descripcion) ?? "",
      categoria: txt(b.categoria),
      cantidad,
      valorEstimado: valor,
      necesidadId: typeof b.necesidadId === "string" && b.necesidadId ? b.necesidadId : undefined,
      municipio: txt(b.municipio) ?? "",
      municipioCodigo: txt(b.municipioCodigo) || undefined,
      fechaPrevista: txt(b.fechaPrevista) || undefined,
    }));
    return NextResponse.json({ ok: true, id });
  } catch (e) {
    if (e instanceof ErrorEspecie) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error(e);
    return NextResponse.json({ error: "Error interno." }, { status: 500 });
  }
}
