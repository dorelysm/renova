import { NextResponse, type NextRequest } from "next/server";
import { verifyToken } from "@/lib/auth/jwt";
import { politicaCsp } from "@/lib/csp";

// Zonas que exigen sesión.
const PROTEGIDAS = /^\/(grupo|rs|donador|admin)(\/|$)/i;

// Pone la CSP en las páginas. En las zonas protegidas solo verifica el JWT; la comprobación en BD
// (usuario activo, rol) ocurre en servidor.
export async function proxy(request: NextRequest) {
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
    // Resto de páginas. /api queda fuera: el proxy guarda el cuerpo en memoria.
    "/((?!api(?:/|$)|_next/static|_next/image|favicon.ico).*)",
  ],
};
