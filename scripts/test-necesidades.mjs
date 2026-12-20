import { PGlite } from "@electric-sql/pglite";
import { migrate, seed } from "./lib/db.mjs";
import { crearBorrador, actualizarCampana, cargarEntrada, validarBasico, normalizar, ErrorDominio } from "../src/lib/dominio/campanas.ts";
import { registrarDonacionEspecie, avanzarDonacion, ErrorEspecie } from "../src/lib/dominio/especie.ts";
import { necesidadesDeCampana, resumenMeta } from "../src/lib/dominio/necesidades.ts";

const db = new PGlite();
const client = {
  async query(sql, params) {
    if (params && params.length) return db.query(sql, params);
    const res = await db.exec(sql);
    return res[res.length - 1] ?? { rows: [] };
  },
};
const ENV = {
  SEED_ADMIN_WALLET: "GTESTADMINAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  SEED_RS_WALLET: "GTESTRSAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  SEED_GRUPO_WALLET: "GTESTGRUPOAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
};
const resultados = [];
async function check(nombre, fn) {
  try { await fn(); resultados.push([true, nombre]); } catch (e) { resultados.push([false, `${nombre} -> ${e.message}`]); }
}
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: esperado ${b}, obtenido ${a}`); };
const falla = async (fn, clase, re, m) => {
  try { await fn(); } catch (e) {
    if (!(e instanceof clase)) throw new Error(`${m}: error inesperado ${e.message}`);
    if (re && !re.test(e.message)) throw new Error(`${m}: mensaje "${e.message}"`);
    return;
  }
  throw new Error(`${m}: debía fallar`);
};

await migrate(client);
await seed(client, { demo: true, env: ENV, warn: () => {} });
const rsU = (await db.query("SELECT id FROM usuario WHERE rol = 'admin'")).rows[0].id;
const grupo = (await db.query("SELECT g.id, g.usuario_id FROM grupo g LIMIT 1")).rows[0];
await db.query("UPDATE grupo SET estado_habilitacion = 'habilitado' WHERE id = $1", [grupo.id]);
const u1 = (await db.query("INSERT INTO usuario (rol, wallet, nombre) VALUES ('donador','GDONANTEUNOAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','Uno') RETURNING id")).rows[0].id;
await db.query("INSERT INTO donador (usuario_id, nombre_o_razon_social, estado_verificacion) VALUES ($1,'Uno','verificado')", [u1]);
const u2 = (await db.query("INSERT INTO usuario (rol, wallet, nombre) VALUES ('donador','GDONANTEDOSAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','Dos') RETURNING id")).rows[0].id;
await db.query("INSERT INTO donador (usuario_id, nombre_o_razon_social, estado_verificacion) VALUES ($1,'Dos','verificado')", [u2]);
const RS = { usuarioId: rsU, rol: "rs" };

const entrada = {
  titulo: "Sembrar árboles", descripcion: "Siembra", meta: 100, presupuesto: 1000000, entregables: ["Informe"],
  hitos: [{ descripcion: "Todo", monto: 1000000 }],
  necesidades: [{ descripcion: "Palas", cantidad: 12, valorUnitario: 30000 }, { descripcion: "Meriendas", cantidad: 30, valorUnitario: 5000 }],
};
const C = await crearBorrador(client, grupo.id, entrada, grupo.usuario_id);
await db.query("UPDATE campana SET estado = 'publicada', tasa_cop_usdc = 4000 WHERE id = $1", [C]);
const otra = (await db.query("INSERT INTO campana (grupo_id, titulo, meta, presupuesto, estado, tasa_cop_usdc) VALUES ($1,'Otra',10,100000,'publicada',4000) RETURNING id", [grupo.id])).rows[0].id;
const necOtra = (await db.query("INSERT INTO necesidad_especie (campana_id, orden, descripcion, cantidad, valor_unitario) VALUES ($1,1,'Ajena',5,1000) RETURNING id", [otra])).rows[0].id;
const base = { campanaId: C, municipio: "Barranquilla" };
let palas;

await check("las necesidades se guardan y se cargan con la campaña", async () => {
  const e = await cargarEntrada(client, C);
  eq(e.necesidades.length, 2, "cantidad de necesidades");
  eq(e.necesidades[0].descripcion, "Palas", "primera");
  eq(e.necesidades[0].valorUnitario, 30000, "valor unitario");
  palas = (await necesidadesDeCampana(client, C))[0];
  eq(palas.disponible, 12, "disponible inicial");
});

await check("la validación rechaza cantidad o valor en cero y descripción vacía", async () => {
  const e = validarBasico(normalizar({ ...entrada, necesidades: [{ descripcion: "", cantidad: 0, valorUnitario: -1 }, { descripcion: "x", cantidad: 1, valorUnitario: 0 }] }));
  if (e.length < 4) throw new Error(`pocos errores: ${e.join(" | ")}`);
  const borrador = await crearBorrador(client, grupo.id, entrada, grupo.usuario_id);
  await falla(() => actualizarCampana(client, borrador, { ...entrada, necesidades: [{ descripcion: "Palas", cantidad: 0, valorUnitario: 10 }] }), ErrorDominio, /cantidad/, "actualizar con cantidad 0");
});

await check("donar a una necesidad usa el valor unitario y reserva la cantidad", async () => {
  const id = await registrarDonacionEspecie(client, u1, { ...base, necesidadId: palas.id, cantidad: 5, valorEstimado: 1 });
  const d = (await db.query("SELECT valor_estimado, descripcion, necesidad_id FROM donacion_especie WHERE id = $1", [id])).rows[0];
  eq(Number(d.valor_estimado), 150000, "valor");
  eq(d.necesidad_id, palas.id, "necesidad");
  const n = (await necesidadesDeCampana(client, C))[0];
  eq(n.enRevision, 5, "en revisión");
  eq(n.cubierta, 0, "aún sin validar");
  eq(n.disponible, 7, "disponible");
});

await check("no se puede donar más de lo que falta", async () => {
  await falla(() => registrarDonacionEspecie(client, u2, { ...base, necesidadId: palas.id, cantidad: 8 }), ErrorEspecie, /Solo faltan 7/, "exceso");
});

await check("al validar RS la cantidad queda cubierta y descuenta de la meta", async () => {
  const id = (await db.query("SELECT id FROM donacion_especie WHERE necesidad_id = $1", [palas.id])).rows[0].id;
  await avanzarDonacion(client, id, "validada", RS);
  const ns = await necesidadesDeCampana(client, C);
  eq(ns[0].cubierta, 5, "cubierta");
  eq(ns[0].enRevision, 0, "ya no en revisión");
  eq(ns[0].disponible, 7, "disponible");
  const m = resumenMeta(1000000, 400000, ns);
  eq(m.especieMeta, 360000 + 150000, "meta en especie");
  eq(m.especieCubierta, 150000, "especie cubierta");
  eq(m.metaTotal, 1510000, "meta total");
  eq(m.cubierto, 550000, "cubierto");
  eq(m.falta, 960000, "falta");
  eq(m.porcentaje, 36, "porcentaje");
});

await check("una donación rechazada o cancelada libera la cantidad", async () => {
  const id = await registrarDonacionEspecie(client, u2, { ...base, necesidadId: palas.id, cantidad: 7 });
  eq((await necesidadesDeCampana(client, C))[0].disponible, 0, "agotada");
  await falla(() => registrarDonacionEspecie(client, u1, { ...base, necesidadId: palas.id, cantidad: 1 }), ErrorEspecie, /ya está cubierto/, "agotada");
  await avanzarDonacion(client, id, "rechazada", RS, { motivo: "No es lo acordado" });
  eq((await necesidadesDeCampana(client, C))[0].disponible, 7, "liberada");
});

await check("una necesidad de otra campaña se rechaza", async () => {
  await falla(() => registrarDonacionEspecie(client, u1, { ...base, necesidadId: necOtra, cantidad: 1 }), ErrorEspecie, /no pertenece/, "ajena");
});

await check("sin necesidad se sigue exigiendo descripción y valor, y no cuenta para la meta", async () => {
  await falla(() => registrarDonacionEspecie(client, u1, { ...base, descripcion: "Mesas", cantidad: 2 }), ErrorEspecie, /valor estimado/, "sin valor");
  const id = await registrarDonacionEspecie(client, u1, { ...base, descripcion: "Mesas de madera", cantidad: 2, valorEstimado: 200000 });
  await avanzarDonacion(client, id, "validada", RS);
  eq((await necesidadesDeCampana(client, C))[0].cubierta, 5, "no cambia lo cubierto");
});

await check("editar la campaña reemplaza las necesidades", async () => {
  await db.query("UPDATE campana SET estado = 'borrador' WHERE id = $1", [otra]);
  const c2 = await crearBorrador(client, grupo.id, entrada, grupo.usuario_id);
  await actualizarCampana(client, c2, { ...entrada, necesidades: [{ descripcion: "Solo árboles", cantidad: 40, valorUnitario: 8000 }] });
  const e = await cargarEntrada(client, c2);
  eq(e.necesidades.length, 1, "una necesidad");
  eq(e.necesidades[0].descripcion, "Solo árboles", "descripción");
});

await check("una campaña sin necesidades da la misma meta que antes", async () => {
  const m = resumenMeta(1000000, 250000, []);
  eq(m.metaTotal, 1000000, "meta");
  eq(m.porcentaje, 25, "porcentaje");
  eq(resumenMeta(1000000, 2000000, []).porcentaje, 100, "tope 100");
});

let fallos = 0;
for (const [ok, nombre] of resultados) { console.log(`${ok ? "OK  " : "FALLO"} ${nombre}`); if (!ok) fallos++; }
console.log(`\n${resultados.length - fallos}/${resultados.length} pruebas`);
process.exit(fallos ? 1 : 0);
