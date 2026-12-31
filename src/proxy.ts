import { NextResponse, type NextRequest } from "next/server";
import { verifyToken } from "@/lib/auth/jwt";
import { solicitudPostValida } from "@/lib/auth/seguridad";
import { politicaCsp } from "@/lib/csp";

// Zonas que exigen sesión.
const PROTEGIDAS = /^\/(grupo|rs|donador|admin)(\/|$)/i;

const MUTAN = /^(POST|PUT|PATCH|DELETE)$/;

// Rechaza las escrituras con un Origin ajeno, sea cual sea la ruta (una codificada como /%61pi no la salta).
// Pone la CSP en las páginas. En las zonas protegidas solo verifica el JWT; la comprobación en BD
// (usuario activo, rol) ocurre en servidor.
export async function proxy(request: NextRequest) {
  if (MUTAN.test(request.method) && !solicitudPostValida(request.headers, { json: false })) {
    return NextResponse.json({ error: "Solicitud no permitida." }, { status: 403 });
  }
  if (/^\/api(\/|$)/i.test(request.nextUrl.pathname)) return NextResponse.next();
  let respuesta = NextResponse.next();
  if (PROTEGIDAS.test(request.nextUrl.pathname)) {
    const token = request.cookies.get("renova_session")?.value;
    if (!(await verifyToken(token, process.env.AUTH_SECRET, "session"))) {
      respuesta = NextResponse.redirect(new URL("/ingresar", request.url));
    }
  }
  respuesta.headers.set("Content-Security-Policy", politicaCsp(process.env));
  return respuesta;
}

export const config = {
  matcher: [
    "/grupo/:path*", "/rs/:path*", "/donador/:path*", "/admin/:path*",
    // Resto de páginas y /api. Quedan fuera las tres rutas de subida: el proxy guarda el cuerpo en memoria;
    // ellas comprueban el origen y limitan el tamaño por su cuenta.
    "/((?!api/(?:evidencias/subir|imagenes|especie/[^/]+/recepcion)/?$|_next/static|_next/image|favicon.ico).*)",
  ],
};
