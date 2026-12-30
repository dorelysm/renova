import { connection } from "next/server";
import { clavePollar } from "@/lib/pollar";

// Solo expone la llave publicable de testnet (es pública por diseño).
export async function GET() {
  await connection();
  return Response.json({ clave: clavePollar() });
}
