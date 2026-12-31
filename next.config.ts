import type { NextConfig } from "next";

// Cabeceras fijas para todas las rutas. La CSP la pone src/proxy.ts porque depende del entorno.
const CABECERAS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  // El navegador la ignora sobre http (despliegue local).
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
];

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Tope del cuerpo que el proxy guarda en memoria. Las rutas de subida quedan fuera de su matcher.
  experimental: { proxyClientMaxBodySize: "1mb" },
  headers: async () => [{ source: "/:path*", headers: CABECERAS }],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
