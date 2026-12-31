import { PGlite } from "@electric-sql/pglite";
import { migrate, seed } from "./lib/db.mjs";
import {
  registrarDonacionEspecie, avanzarDonacion, confirmarRecepcion, rechazarRecepcion, evidenciaRecepcion, donacionEspecie, donacionesDelDonador, listarEspecie, especiePublica, movimientos, datosParaAncla, registrarAncla, anclasDeDonacion, registroParaAncla, donacionesDemoradas, datosConstancia, ErrorEspecie,
} from "../src/lib/dominio/especie.ts";
import { etiquetaAncla } from "../src/lib/stellar/ancla.ts";
import { bandejaPendientes } from "../src/lib/dominio/bandeja.ts";
import { transparenciaCampana } from "../src/lib/dominio/transparencia.ts";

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
const falla = async (fn, re, m) => {
  try { await fn(); } catch (e) {
    if (!(e instanceof ErrorEspecie)) throw new Error(`${m}: error inesperado ${e.message}`);
    if (re && !re.test(e.message)) throw new Error(`${m}: mensaje "${e.message}"`);
    return;
  }
  throw new Error(`${m}: debía fallar`);
};

await migrate(client);
await seed(client, { demo: true, env: ENV, warn: () => {} });
const rsU = (await db.query("SELECT id FROM usuario WHERE rol = 'admin'")).rows[0].id;
const grupo = (await db.query("SELECT g.id, g.usuario_id FROM grupo g LIMIT 1")).rows[0];
const otroGrupoU = (await db.query("INSERT INTO usuario (rol, wallet, nombre) VALUES ('grupo','GOTROGRUPOAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA','Otro') RETURNING id")).rows[0].id;
const donante = async (wallet, nombre, est) => {
  const u = (await db.query("INSERT INTO usuario (rol, wallet, nombre) VALUES ('donador', $1, $2) RETURNING id", [wallet, nombre])).rows[0].id;
  const d = (await db.query("INSERT INTO donador (usuario_id, nombre_o_razon_social, estado_verificacion) VALUES ($1,$2,$3) RETURNING id", [u, nombre, est])).rows[0].id;
  return { u, d };
};
const D1 = await donante("GDONANTEUNOAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", "Donante Uno", "verificado");
const D2 = await donante("GDONANTEDOSAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", "Donante Dos", "pendiente");
const D3 = await donante("GDONANTETRESAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", "Donante Tres", "verificado");
const camp = async (estado, titulo) => (await db.query(
  "INSERT INTO campana (grupo_id, titulo, meta, presupuesto, estado, tasa_cop_usdc) VALUES ($1,$2,1000000,1000000,$3,4000) RETURNING id", [grupo.id, titulo, estado])).rows[0].id;
const C = await camp("publicada", "Pública");
const Cborrador = await camp("borrador", "Borrador");
const Cotra = await camp("publicada", "Otra");
const entregableOtra = (await db.query("INSERT INTO entregable (campana_id, descripcion) VALUES ($1,'x') RETURNING id", [Cotra])).rows[0].id;
const entregable = (await db.query("INSERT INTO entregable (campana_id, descripcion) VALUES ($1,'Tambores') RETURNING id", [C])).rows[0].id;

const base = { campanaId: C, descripcion: "12 tambores de madera", categoria: "Instrumentos", cantidad: 12, valorEstimado: 600000, municipio: "Barranquilla", municipioCodigo: "08001" };
const A = { usuarioId: D1.u, rol: "donador" }, RS = { usuarioId: rsU, rol: "rs" }, G = { usuarioId: grupo.usuario_id, rol: "grupo" };
const HASH = "a".repeat(64);
let id;

await check("registro: donador verificado crea donación 'registrada' con movimiento y auditoría", async () => {
  id = await registrarDonacionEspecie(client, D1.u, { ...base, entregableId: entregable });
  const d = await donacionEspecie(client, id);
  eq(d.estado, "registrada", "estado"); eq(d.valorEstimado, 600000, "valor"); eq(d.cantidad, 12, "cantidad"); eq(d.municipio, "Barranquilla", "municipio");
  eq((await movimientos(client, id)).length, 1, "movimientos");
  eq((await db.query("SELECT count(*)::int n FROM auditoria WHERE accion='especie:registrada' AND entidad_id=$1", [id])).rows[0].n, 1, "auditoría");
});
await check("registro: rechaza donador no verificado, campaña no publicada y datos inválidos", async () => {
  await falla(() => registrarDonacionEspecie(client, D2.u, base), /verificaci/, "pendiente");
  await falla(() => registrarDonacionEspecie(client, rsU, base), /donador/, "no es donador");
  await falla(() => registrarDonacionEspecie(client, D1.u, { ...base, campanaId: Cborrador }), /no recibe/, "borrador");
  await falla(() => registrarDonacionEspecie(client, D1.u, { ...base, valorEstimado: 0 }), /valor/, "valor 0");
  await falla(() => registrarDonacionEspecie(client, D1.u, { ...base, descripcion: "ab" }), /descripci/, "descripción corta");
  await falla(() => registrarDonacionEspecie(client, D1.u, { ...base, municipio: "" }), /municipio/, "sin municipio");
  await falla(() => registrarDonacionEspecie(client, D1.u, { ...base, municipioCodigo: "8001" }), /5 d/, "código inválido");
  await falla(() => registrarDonacionEspecie(client, D1.u, { ...base, entregableId: entregableOtra }), /entregable/, "entregable ajeno");
  await falla(() => registrarDonacionEspecie(client, D1.u, { ...base, cantidad: -1 }), /cantidad/, "cantidad negativa");
});
await check("orden: no se pueden saltar pasos", async () => {
  await falla(() => avanzarDonacion(client, id, "entregada", RS), /No se puede pasar/, "registrada→entregada");
  await falla(() => avanzarDonacion(client, id, "en_transito", RS, { zona: "x" }), /No se puede pasar/, "registrada→en_transito");
  await falla(() => avanzarDonacion(client, id, "en_uso", G), /No se puede pasar/, "registrada→en_uso");
});
await check("validar: solo RS; el donador y el grupo no", async () => {
  await falla(() => avanzarDonacion(client, id, "validada", A), /Solo RS/, "donador");
  await falla(() => avanzarDonacion(client, id, "validada", G), /Solo RS/, "grupo");
});
await check("validar: RS conserva o ajusta el valor", async () => {
  await avanzarDonacion(client, id, "validada", RS, { valorValidado: 550000 });
  const d = await donacionEspecie(client, id);
  eq(d.estado, "validada", "estado"); eq(d.valorValidado, 550000, "ajustado"); eq(d.valorEstimado, 600000, "el estimado no cambia");
  const id2 = await registrarDonacionEspecie(client, D1.u, base);
  await avanzarDonacion(client, id2, "validada", RS);
  eq((await donacionEspecie(client, id2)).valorValidado, 600000, "por defecto = estimado");
});
await check("rechazar: exige motivo y queda final", async () => {
  const r = await registrarDonacionEspecie(client, D1.u, base);
  await falla(() => avanzarDonacion(client, r, "rechazada", RS), /motivo/, "sin motivo");
  await falla(() => avanzarDonacion(client, r, "rechazada", A, { motivo: "no me gusta" }), /Solo RS/, "donador");
  await avanzarDonacion(client, r, "rechazada", RS, { motivo: "No cumple con lo solicitado" });
  eq((await donacionEspecie(client, r)).estado, "rechazada", "estado");
  eq((await donacionEspecie(client, r)).motivo, "No cumple con lo solicitado", "motivo");
  await falla(() => avanzarDonacion(client, r, "validada", RS), /No se puede pasar/, "final");
});
await check("tránsito: dueño o RS, con zona; otro donador no", async () => {
  await falla(() => avanzarDonacion(client, id, "en_transito", { usuarioId: D3.u, rol: "donador" }, { zona: "Soledad" }), /Solo el donador/, "otro donador");
  await falla(() => avanzarDonacion(client, id, "en_transito", A), /zona/, "sin zona");
  await avanzarDonacion(client, id, "en_transito", A, { zona: "Soledad", detalle: "Bodega de la calle 1 #2-3" });
  eq((await donacionEspecie(client, id)).estado, "en_transito", "estado");
});
await check("entrega: exige confirmación del grupo con evidencia; solo el grupo dueño; RS acepta", async () => {
  await falla(() => avanzarDonacion(client, id, "entregada", RS), /confirmar la recepci/, "sin confirmar");
  await falla(() => confirmarRecepcion(client, id, otroGrupoU, { sha256: HASH, key: "k", cumplePrivacidad: true }), /Solo el grupo receptor/, "otro grupo");
  await falla(() => confirmarRecepcion(client, id, grupo.usuario_id, { sha256: "xyz", key: "k", cumplePrivacidad: true }), /SHA-256/, "hash inválido");
  await falla(() => confirmarRecepcion(client, id, grupo.usuario_id, { sha256: HASH, key: "k", cumplePrivacidad: false }), /privacidad/, "sin privacidad");
  await confirmarRecepcion(client, id, grupo.usuario_id, { sha256: HASH.toUpperCase(), key: "evidencias/especie/x.jpg", zona: "Barranquilla", cumplePrivacidad: true });
  await falla(() => confirmarRecepcion(client, id, grupo.usuario_id, { sha256: HASH, key: "k", cumplePrivacidad: true }), /ya fue confirmada/, "doble confirmación");
  await falla(() => avanzarDonacion(client, id, "entregada", G), /Solo RS/, "el grupo no acepta");
  await avanzarDonacion(client, id, "entregada", RS);
  eq((await donacionEspecie(client, id)).estado, "entregada", "estado");
  eq((await donacionEspecie(client, id)).recepcionConfirmada, true, "confirmada");
});
await check("uso: solo el grupo receptor; luego es final", async () => {
  await falla(() => avanzarDonacion(client, id, "en_uso", { usuarioId: otroGrupoU, rol: "grupo" }), /Solo el grupo receptor/, "otro grupo");
  await avanzarDonacion(client, id, "en_uso", G);
  eq((await donacionEspecie(client, id)).estado, "en_uso", "estado");
  await falla(() => avanzarDonacion(client, id, "cancelada", RS, { motivo: "ya no sirve" }), /No se puede pasar/, "final");
});
await check("cancelar: dueño o RS con motivo, solo antes de entregar", async () => {
  const c = await registrarDonacionEspecie(client, D1.u, base);
  await falla(() => avanzarDonacion(client, c, "cancelada", A), /motivo/, "sin motivo");
  await falla(() => avanzarDonacion(client, c, "cancelada", { usuarioId: D3.u, rol: "donador" }, { motivo: "no es mía" }), /Solo el donador/, "ajeno");
  await avanzarDonacion(client, c, "cancelada", A, { motivo: "Ya no puedo donarlo" });
  eq((await donacionEspecie(client, c)).estado, "cancelada", "estado");
});
await check("custodia: movimientos en orden, sin exponer el detalle privado", async () => {
  const m = await movimientos(client, id);
  const md = await movimientos(client, id, { conDetalle: true });
  eq(md.filter((x) => x.detalle).length, 1, "con detalle");
  eq(m.map((x) => x.estado).join(","), "registrada,validada,en_transito,en_transito,entregada,en_uso", "secuencia");
  const json = JSON.stringify(m);
  if (json.includes("Bodega") || m.some((x) => x.detalle !== null)) throw new Error("expone el detalle privado");
  const priv = (await db.query("SELECT detalle_privado FROM movimiento_custodia WHERE donacion_id=$1 AND detalle_privado IS NOT NULL", [id])).rows;
  eq(priv.length, 1, "el detalle queda guardado en la base");
  eq(m[3].evidenciaSha256, HASH, "hash en minúsculas");
});
await check("el donador ve solo las suyas", async () => {
  const mias = await donacionesDelDonador(client, D1.u);
  if (mias.length < 4) throw new Error(`pocas: ${mias.length}`);
  eq((await donacionesDelDonador(client, D3.u)).length, 0, "D3 sin donaciones");
});
await check("listado: filtra por estado y por donador, con título de campaña y nombre", async () => {
  await registrarDonacionEspecie(client, D1.u, { ...base, descripcion: "Una donación pendiente de revisión" });
  const todas = await listarEspecie(client);
  if (todas.length !== 5) throw new Error(`pocas: ${todas.length}`);
  const reg = await listarEspecie(client, { estados: ["registrada"] });
  if (!reg.length || reg.some((x) => x.estado !== "registrada")) throw new Error("filtro por estado");
  const mias = await listarEspecie(client, { donadorUsuarioId: D1.u });
  eq(mias.length, todas.length, "todas son de D1");
  eq(mias[0].campanaTitulo, "Pública", "título de campaña"); eq(mias[0].donador, "Donante Uno", "nombre del donador");
  eq((await listarEspecie(client, { donadorUsuarioId: D3.u })).length, 0, "D3 vacío");
});
await check("recepción devuelta por RS: el grupo puede volver a confirmar; evidencia y filtro por grupo", async () => {
  const x = await registrarDonacionEspecie(client, D1.u, base);
  await avanzarDonacion(client, x, "validada", RS);
  await avanzarDonacion(client, x, "en_transito", A, { zona: "Soledad" });
  await falla(() => rechazarRecepcion(client, x, RS, "motivo largo"), /pendiente de revisar/, "sin confirmar");
  await confirmarRecepcion(client, x, grupo.usuario_id, { sha256: HASH, key: "evidencias/especie/y.jpg", cumplePrivacidad: true });
  const ev = await evidenciaRecepcion(client, x);
  eq(ev.key, "evidencias/especie/y.jpg", "clave de evidencia"); eq(ev.sha256, HASH, "hash");
  await falla(() => rechazarRecepcion(client, x, G, "no puedo hacerlo"), /Solo RS/, "el grupo no revisa");
  await falla(() => rechazarRecepcion(client, x, RS, "no"), /motivo/, "motivo corto");
  await rechazarRecepcion(client, x, RS, "Se ven rostros de menores");
  eq((await donacionEspecie(client, x)).recepcionConfirmada, false, "confirmación limpia");
  await falla(() => avanzarDonacion(client, x, "entregada", RS), /confirmar la recepci/, "no se puede entregar");
  await confirmarRecepcion(client, x, grupo.usuario_id, { sha256: "b".repeat(64), key: "evidencias/especie/z.jpg", cumplePrivacidad: true });
  await avanzarDonacion(client, x, "entregada", RS);
  eq((await evidenciaRecepcion(client, x)).key, "evidencias/especie/z.jpg", "última evidencia");
  const delGrupo = await listarEspecie(client, { grupoUsuarioId: grupo.usuario_id });
  if (!delGrupo.some((d) => d.id === x)) throw new Error("falta en el listado del grupo");
  eq((await listarEspecie(client, { grupoUsuarioId: otroGrupoU })).length, 0, "otro grupo vacío");
  const notas = (await movimientos(client, x)).map((m) => m.nota ?? "").join("|");
  if (!notas.includes("Recepción devuelta por RS")) throw new Error("no quedó el movimiento de devolución");
});
await check("vista pública: solo validadas en adelante, sin donador, detalle ni notas; total aparte", async () => {
  const p = await especiePublica(client, C);
  if (!p.items.length) throw new Error("sin items");
  if (p.items.some((i) => ["registrada", "rechazada", "cancelada"].includes(i.estado))) throw new Error("incluye estados no públicos");
  const json = JSON.stringify(p);
  for (const prohibido of ["Donante Uno", "Bodega", "Se ven rostros", "devuelta", "evidencias/", HASH, "donador", "detalle"]) {
    if (json.includes(prohibido)) throw new Error(`expone "${prohibido}"`);
  }
  eq(p.valorTotal, p.items.reduce((a, i) => a + i.valor, 0), "total");
  if (!p.items.every((i) => i.valor > 0)) throw new Error("valor validado faltante");
  const en = p.items.find((i) => i.estado === "en_uso");
  eq(en.historial.map((h) => h.estado).join(","), "validada,en_transito,en_transito,entregada,en_uso", "historial público");
  eq((await especiePublica(client, Cotra)).items.length, 0, "otra campaña vacía");
});
await check("ancla: solo RS, solo desde el paso alcanzado, hash estable y una sola vez por paso", async () => {
  const y = await registrarDonacionEspecie(client, D1.u, { ...base, descripcion: "Mesas plegables para el taller" });
  await falla(() => datosParaAncla(client, y, "validacion", RS), /aún no llegó/, "sin validar");
  await avanzarDonacion(client, y, "validada", RS, { valorValidado: 400000 });
  await falla(() => datosParaAncla(client, y, "validacion", A), /Solo RS/, "donador");
  await falla(() => datosParaAncla(client, y, "validacion", G), /Solo RS/, "grupo");
  await falla(() => datosParaAncla(client, y, "entrega", RS), /aún no llegó/, "entrega sin entregar");
  const d1 = await datosParaAncla(client, y, "validacion", RS);
  eq(d1.municipioCodigo, "08001", "municipio DANE"); eq(d1.hash.length, 64, "sha256");
  // El hash no cambia cuando la donación avanza después del paso anclado.
  await avanzarDonacion(client, y, "en_transito", A, { zona: "Soledad", detalle: "Calle 1 #2-3 piso 4" });
  eq((await registroParaAncla(client, y, "validacion")).hash, d1.hash, "hash estable");
  const etiqueta = etiquetaAncla({ donacionId: y, paso: "validacion", municipioCodigo: d1.municipioCodigo });
  const tx = "c".repeat(64);
  await falla(() => registrarAncla(client, y, "validacion", { etiqueta, hash: "0".repeat(64), txHash: tx }, RS), /no coincide/, "hash distinto");
  await falla(() => registrarAncla(client, y, "validacion", { etiqueta: etiqueta.replace(":val:", ":ent:"), hash: d1.hash, txHash: tx }, RS), /no corresponde/, "paso distinto");
  await falla(() => registrarAncla(client, y, "validacion", { etiqueta: etiquetaAncla({ donacionId: id, paso: "validacion", municipioCodigo: "08001" }), hash: d1.hash, txHash: tx }, RS), /no corresponde/, "otra donación");
  await falla(() => registrarAncla(client, y, "validacion", { etiqueta, hash: d1.hash, txHash: "xyz" }, RS), /inválido/, "tx inválida");
  await registrarAncla(client, y, "validacion", { etiqueta, hash: d1.hash, txHash: tx }, RS);
  await falla(() => datosParaAncla(client, y, "validacion", RS), /ya tiene su ancla/, "duplicada");
  await falla(() => registrarAncla(client, y, "validacion", { etiqueta, hash: d1.hash, txHash: "d".repeat(64) }, RS), /ya tiene su ancla/, "doble registro");
  const a = await anclasDeDonacion(client, y);
  eq(a.length, 1, "una ancla"); eq(a[0].coincide, true, "coincide"); eq(a[0].etiqueta, etiqueta, "etiqueta");
  eq((await db.query("SELECT count(*)::int n FROM auditoria WHERE accion='especie:ancla_val' AND entidad_id=$1", [y])).rows[0].n, 1, "auditoría");
  // Si alguien altera el registro después del ancla, la vista lo detecta.
  await db.query("UPDATE donacion_especie SET descripcion = 'Otra cosa' WHERE id = $1", [y]);
  eq((await anclasDeDonacion(client, y))[0].coincide, false, "alteración detectada");
});
await check("ancla de entrega: incluye el hash de la evidencia y aparece en la vista pública sin datos privados", async () => {
  const d = await datosParaAncla(client, id, "entrega", RS);
  const e = await datosParaAncla(client, id, "validacion", RS);
  if (d.hash === e.hash) throw new Error("los pasos deben dar hashes distintos");
  await registrarAncla(client, id, "entrega", { etiqueta: etiquetaAncla({ donacionId: id, paso: "entrega", municipioCodigo: d.municipioCodigo }), hash: d.hash, txHash: "e".repeat(64) }, RS);
  const p = await especiePublica(client, C);
  const it = p.items.find((i) => i.id === id);
  eq(it.anclas.length, 1, "ancla pública"); eq(it.anclas[0].paso, "entrega", "paso"); eq(it.anclas[0].coincide, true, "coincide");
  const json = JSON.stringify(p);
  for (const prohibido of ["Donante Uno", "Bodega", "evidencias/", HASH]) if (json.includes(prohibido)) throw new Error(`expone "${prohibido}"`);
  // el hash de la evidencia entra en el resumen (no se publica) y queda fuera de la etiqueta
  if (it.anclas[0].etiqueta.includes(HASH)) throw new Error("la etiqueta lleva el hash de evidencia");
});
await check("cliente ya conectado (como el de conConexion): no vuelve a conectar y las transacciones funcionan", async () => {
  // Imita un PoolClient de pg: tiene connect() (que falla si ya está conectado) y release().
  const yaConectado = { query: client.query.bind(client), connect: async () => { throw new Error("Client has already been connected. You cannot reuse a client."); }, release: () => {} };
  const z = await registrarDonacionEspecie(yaConectado, D1.u, { ...base, descripcion: "Cable XLR de diez metros" });
  await avanzarDonacion(yaConectado, z, "validada", RS);
  eq((await donacionEspecie(client, z)).estado, "validada", "estado");
  // Un Pool sí debe pedir su propio cliente.
  let pedidos = 0;
  const pool = { query: client.query.bind(client), connect: async () => { pedidos++; return { query: client.query.bind(client), release: () => {} }; } };
  await avanzarDonacion(pool, z, "en_transito", A, { zona: "Soledad" });
  eq(pedidos, 1, "el Pool presta un cliente");
});
await check("el valor en especie nunca se suma a los USDC recibidos", async () => {
  const t = await transparenciaCampana(client, C);
  eq(t.recibido, 0, "recibido");
});

await check("alertas: validada y en tránsito sin movimiento más allá del umbral (15 por defecto), configurable", async () => {
  const hace = (d) => new Date(Date.now() - d * 86400000).toISOString();
  const nueva = async (desc) => { const id = await registrarDonacionEspecie(client, D1.u, { ...base, descripcion: desc }); return id; };
  const vieja = await nueva("Alerta: validada vieja"); await avanzarDonacion(client, vieja, "validada", RS);
  const transito = await nueva("Alerta: en tránsito viejo"); await avanzarDonacion(client, transito, "validada", RS); await avanzarDonacion(client, transito, "en_transito", A, { zona: "Soledad" });
  const reciente = await nueva("Alerta: validada reciente"); await avanzarDonacion(client, reciente, "validada", RS);
  const limite = await nueva("Alerta: validada en el límite"); await avanzarDonacion(client, limite, "validada", RS);
  await db.query("UPDATE movimiento_custodia SET fecha = $2 WHERE donacion_id = $1", [vieja, hace(20)]);
  await db.query("UPDATE movimiento_custodia SET fecha = $2 WHERE donacion_id = $1", [transito, hace(18)]);
  await db.query("UPDATE movimiento_custodia SET fecha = $2 WHERE donacion_id = $1", [reciente, hace(3)]);
  await db.query("UPDATE movimiento_custodia SET fecha = $2 WHERE donacion_id = $1", [limite, hace(15)]);
  let d = await donacionesDemoradas(client);
  const ids = d.map((x) => x.id);
  eq(ids.includes(vieja) && ids.includes(transito), true, "las dos viejas alertan");
  eq(ids.includes(reciente), false, "la reciente no");
  eq(ids.includes(limite), false, "exactamente 15 días no alerta (más de N)");
  eq(d.find((x) => x.id === transito).dias >= 18, true, "días");
  eq(d[0].dias >= d[d.length - 1].dias, true, "orden: la más atrasada primero");
  const b = (await bandejaPendientes(client)).find((p) => p.clave === "especie_demorada");
  eq(b.cantidad, d.length, "la bandeja cuenta lo mismo");
  await db.query("UPDATE parametro SET valor = '25' WHERE clave = 'dias_alerta_transito'");
  d = await donacionesDemoradas(client);
  eq(d.some((x) => x.id === transito), false, "con umbral 25 el tránsito de 18 días ya no alerta");
  eq((await bandejaPendientes(client)).find((p) => p.clave === "especie_demorada").cantidad, d.length, "bandeja con umbral 25");
  await db.query("UPDATE parametro SET valor = '15' WHERE clave = 'dias_alerta_transito'");
  await db.query("DELETE FROM parametro WHERE clave IN ('dias_alerta_transito','dias_alerta_validada')");
  eq((await donacionesDemoradas(client)).some((x) => x.id === vieja), true, "sin parámetros se usa 15");
  await db.query("INSERT INTO parametro (clave, valor) VALUES ('dias_alerta_transito','15'), ('dias_alerta_validada','15')");
});
await check("constancia: solo Entregada o En uso, solo el donador dueño (o RS), sin detalle privado", async () => {
  const otro = await donante("GDONANTEDOSAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", "Donante Dos", "verificado");
  const id = await registrarDonacionEspecie(client, D1.u, { ...base, descripcion: "Constancia: tambores" });
  eq(await datosConstancia(client, id), null, "registrada: no hay constancia");
  await avanzarDonacion(client, id, "validada", RS, { valorValidado: 550000 });
  await avanzarDonacion(client, id, "en_transito", A, { zona: "Soledad", detalle: "Calle 1 # 2-3 (privado)" });
  eq(await datosConstancia(client, id), null, "en tránsito: no hay constancia");
  await confirmarRecepcion(client, id, grupo.usuario_id, { sha256: "a".repeat(64), key: "k/ev.jpg", zona: "Barranquilla", cumplePrivacidad: true });
  await avanzarDonacion(client, id, "entregada", RS);
  const c = await datosConstancia(client, id);
  eq(c.estado, "entregada", "estado"); eq(c.donador, "Donante Uno", "donador"); eq(c.valorValidado, 550000, "valor validado");
  eq(c.entregadaEn instanceof Date, true, "fecha de entrega");
  eq(JSON.stringify(c).includes("Calle 1"), false, "sin detalle privado");
  eq((await datosConstancia(client, id, D1.u)).id, id, "el dueño la ve");
  eq(await datosConstancia(client, id, otro.u), null, "otro donador no");
  await avanzarDonacion(client, id, "en_uso", G);
  eq((await datosConstancia(client, id)).estado, "en_uso", "en uso también");
});

await check("custodia: con detalleDe cada uno ve solo el detalle que escribió; conDetalle ve todo", async () => {
  const w = await registrarDonacionEspecie(client, D1.u, { ...base, descripcion: "Detalle por autor: atriles" });
  await avanzarDonacion(client, w, "validada", RS, { detalle: "Sede RS" });
  await avanzarDonacion(client, w, "en_transito", A, { zona: "Soledad", detalle: "Casa del donador" });
  await confirmarRecepcion(client, w, grupo.usuario_id, { sha256: HASH, key: "k/w.jpg", cumplePrivacidad: true });
  await avanzarDonacion(client, w, "entregada", RS, { detalle: "Entrega anotada por RS" });
  await avanzarDonacion(client, w, "en_uso", G, { detalle: "Salón del grupo" });
  const detalles = async (opciones) => (await movimientos(client, w, opciones)).map((m) => m.detalle).filter((d) => d !== null).join("|");
  eq(await detalles({ detalleDe: D1.u }), "Casa del donador", "donador: solo lo suyo");
  eq(await detalles({ detalleDe: D3.u }), "", "otro usuario: nada");
  eq(await detalles({ detalleDe: "" }), "", "detalleDe vacío");
  eq(await detalles({}), "", "sin opciones");
  eq(await detalles({ conDetalle: true }), "Sede RS|Casa del donador|Entrega anotada por RS|Salón del grupo", "conDetalle: todo");
});

const fallos = resultados.filter(([ok]) => !ok);
for (const [ok, n] of resultados) console.log(`${ok ? "OK  " : "FAIL"} ${n}`);
console.log(`\n${resultados.length - fallos.length}/${resultados.length} pruebas pasan`);
await db.close();
process.exit(fallos.length ? 1 : 0);
