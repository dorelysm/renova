// Imágenes de campañas y perfil del grupo (issue #73): validación, consentimiento, propiedad y visibilidad pública.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { migrate, seed } from "./lib/db.mjs";
import { validarImagen, guardarFotoGrupo, guardarPortada, guardarTextosPerfil, imagenPublica, imagenIncrustada } from "../src/lib/dominio/imagenes.ts";
import { perfilOrganizacion } from "../src/lib/dominio/perfil.ts";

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
async function check(n, fn) { try { await fn(); resultados.push([true, n]); } catch (e) { resultados.push([false, `${n} -> ${e.message}`]); } }
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: esperado ${b}, obtenido ${a}`); };
const falla = async (fn, re, m) => { try { await fn(); } catch (e) { if (re.test(e.message)) return; throw new Error(`${m}: mensaje inesperado "${e.message}"`); } throw new Error(`${m}: debía fallar`); };

const jpg = (n = 100) => { const b = new Uint8Array(n); b.set([0xff, 0xd8, 0xff, 0xe0]); return b; };
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 1, 2, 3]);

await migrate(client);
await seed(client, { demo: true, env: ENV, warn: () => {} });
const g = (await db.query("SELECT g.id, g.usuario_id FROM grupo g LIMIT 1")).rows[0];
const otro = (await db.query("SELECT id FROM usuario WHERE id <> $1 LIMIT 1", [g.usuario_id])).rows[0].id;
const nuevaCampana = async (estado) => (await db.query(
  `INSERT INTO campana (grupo_id, titulo, descripcion, estado, meta, presupuesto, publicada_en)
   VALUES ($1, 'Con portada', 'd', $2, 10, 1000000, now()) RETURNING id`, [g.id, estado])).rows[0].id;

await check("acepta JPG y PNG; rechaza PDF, vacío y más de 1,5 MB", async () => {
  eq(validarImagen(jpg()).mime, "image/jpeg", "jpg");
  eq(validarImagen(png).mime, "image/png", "png");
  await falla(() => validarImagen(pdf), /Formato no permitido/, "pdf");
  await falla(() => validarImagen(new Uint8Array(0)), /vacía/, "vacío");
  await falla(() => validarImagen(jpg(1.5 * 1024 * 1024 + 1)), /1,5 MB/, "grande");
});
await check("el tipo se detecta por los bytes, no por el nombre", async () => {
  await falla(() => validarImagen(new Uint8Array([1, 2, 3, 4, 5])), /Formato no permitido/, "basura");
});
await check("sin consentimiento no se guarda la foto del grupo", async () => {
  const b = jpg();
  await falla(() => guardarFotoGrupo(client, g.usuario_id, b, validarImagen(b), false), /autorización/, "consentimiento");
  eq((await db.query("SELECT count(*)::int AS n FROM imagen")).rows[0].n, 0, "imágenes");
});
let foto1;
await check("guarda la foto del grupo y reemplaza la anterior", async () => {
  const b = jpg(200);
  foto1 = await guardarFotoGrupo(client, g.usuario_id, b, validarImagen(b), true);
  const b2 = jpg(300);
  const foto2 = await guardarFotoGrupo(client, g.usuario_id, b2, validarImagen(b2), true);
  eq((await db.query("SELECT foto_id FROM grupo WHERE id = $1", [g.id])).rows[0].foto_id, foto2, "foto actual");
  eq((await db.query("SELECT count(*)::int AS n FROM imagen WHERE id = $1", [foto1])).rows[0].n, 0, "anterior borrada");
  foto1 = foto2;
});
const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), "utf8");
// Estados reales según la restricción CHECK de la base de datos: un estado nuevo queda cubierto solo.
const ESTADOS = [...leer("../db/migrations/002_campana_v03.sql").match(/campana_estado_check\s+CHECK \(estado IN \(([^)]*)\)/)[1].matchAll(/'(\w+)'/g)].map((m) => m[1]);
const EDITABLES = ["borrador", "subida", "rechazada"];
const PUBLICOS = ["publicada", "en_ejecucion", "completada"];
const RECHAZO = /no se puede cambiar/;
const contar = async () => (await db.query("SELECT count(*)::int AS n FROM imagen")).rows[0].n;
const portadaDe = async (cid) => (await db.query("SELECT portada_id FROM campana WHERE id = $1", [cid])).rows[0].portada_id;
const filaDe = async (id) => (await db.query("SELECT sha256 FROM imagen WHERE id = $1", [id])).rows[0];
const ponerEstado = (cid, estado) => db.query("UPDATE campana SET estado = $1 WHERE id = $2", [estado, cid]);
const subir = (cid, b, c = client) => guardarPortada(c, g.usuario_id, cid, b, validarImagen(b), true);

await check("solo el dueño puede poner la portada de una campaña", async () => {
  const cid = await nuevaCampana("borrador");
  const b = jpg();
  const antes = await contar();
  await falla(() => guardarPortada(client, otro, cid, b, validarImagen(b), true), /no encontrada/, "ajena");
  eq(await contar(), antes, "sin filas tras campaña ajena");
  const id = await subir(cid, b);
  eq(await portadaDe(cid), id, "portada");
});
await check("la lista de estados de portada editable coincide con la del texto", async () => {
  const lista = (ruta, nombre) => [...leer(ruta).match(new RegExp(`${nombre}: Estado\\[\\] = \\[([^\\]]*)\\]`))[1].matchAll(/"(\w+)"/g)].map((m) => m[1]).sort().join();
  const portada = lista("../src/lib/dominio/imagenes.ts", "ESTADOS_PORTADA_EDITABLE");
  eq(portada, lista("../src/lib/dominio/campanas.ts", "ESTADOS_EDITABLES"), "listas");
  eq(portada, [...EDITABLES].sort().join(), "regla acordada");
  eq(EDITABLES.concat(PUBLICOS).every((e) => ESTADOS.includes(e)), true, "estados en la base de datos");
});
for (const estado of ESTADOS) {
  const editable = EDITABLES.includes(estado);
  await check(`portada en ${estado}: ${editable ? "se reemplaza" : "se rechaza sin huérfanos y conserva la anterior"}`, async () => {
    const cid = await nuevaCampana("borrador");
    const a = await subir(cid, jpg(110));
    const shaA = (await filaDe(a)).sha256;
    await ponerEstado(cid, estado);
    const antes = await contar();
    if (editable) {
      const nueva = await subir(cid, jpg(120));
      eq(await portadaDe(cid), nueva, "portada nueva");
      eq(await filaDe(a), undefined, "anterior borrada");
    } else {
      await falla(() => subir(cid, jpg(120)), RECHAZO, estado);
      eq(await portadaDe(cid), a, "portada anterior");
      eq((await filaDe(a))?.sha256, shaA, "fila anterior intacta");
    }
    eq(await contar(), antes, "total de imágenes");

    const sin = await nuevaCampana(estado);
    const antesSin = await contar();
    if (editable) {
      const id = await subir(sin, jpg(130));
      eq(await portadaDe(sin), id, "primera portada");
      eq(await contar(), antesSin + 1, "una fila más");
    } else {
      await falla(() => subir(sin, jpg(130)), RECHAZO, `${estado} sin portada`);
      eq(await portadaDe(sin), null, "sigue sin portada");
      eq(await contar(), antesSin, "sin huérfanos");
    }
  });
  await check(`imagenPublica con la campaña en ${estado}`, async () => {
    const cid = await nuevaCampana("borrador");
    const id = await subir(cid, jpg(140));
    await ponerEstado(cid, estado);
    eq((await imagenPublica(client, id))?.mime ?? null, PUBLICOS.includes(estado) ? "image/jpeg" : null, "visibilidad");
  });
}
await check("si la campaña se envía a revisión durante la subida, la portada no cambia (sin carrera)", async () => {
  const cid = await nuevaCampana("subida");
  const a = await subir(cid, jpg(160));
  const antes = await contar();
  let cambiado = false;
  const carrera = {
    async query(sql, params) {
      if (/^\s*UPDATE campana SET portada_id/.test(sql)) { cambiado = true; await ponerEstado(cid, "en_revision"); }
      return client.query(sql, params);
    },
  };
  await falla(() => subir(cid, jpg(170), carrera), RECHAZO, "carrera");
  eq(cambiado, true, "se simuló el cambio de estado");
  eq(await portadaDe(cid), a, "portada anterior");
  eq(await contar(), antes, "sin huérfanos");
});
await check("imagenIncrustada devuelve null sin id, con id inválido o inexistente", async () => {
  for (const id of [null, undefined, "", "no-es-uuid", "00000000-0000-0000-0000-000000000000"]) {
    eq(await imagenIncrustada(client, id), null, `id ${id}`);
  }
});
await check("imagenIncrustada incrusta los mismos bytes, también de una portada no pública", async () => {
  for (const [datos, mime] of [[jpg(180), "image/jpeg"], [png, "image/png"]]) {
    const id = await subir(await nuevaCampana("borrador"), datos);
    eq(await imagenPublica(client, id), null, "no pública");
    const url = await imagenIncrustada(client, id);
    const prefijo = `data:${mime};base64,`;
    eq(url.startsWith(prefijo), true, "prefijo");
    eq(url.slice(prefijo.length), Buffer.from(datos).toString("base64"), "contenido");
  }
});
await check("la imagen se sirve públicamente solo si es foto de grupo activo o portada de campaña visible", async () => {
  const pub = await imagenPublica(client, foto1);
  eq(pub?.mime, "image/jpeg", "foto pública");
  const cb = await nuevaCampana("borrador");
  const b = jpg(150);
  const idb = await guardarPortada(client, g.usuario_id, cb, b, validarImagen(b), true);
  eq(await imagenPublica(client, idb), null, "portada de borrador");
  await db.query("UPDATE campana SET estado = 'publicada' WHERE id = $1", [cb]);
  eq((await imagenPublica(client, idb))?.mime, "image/jpeg", "portada publicada");
  eq(await imagenPublica(client, "no-es-uuid"), null, "id inválido");
});
await check("los textos del perfil se recortan, validan y se muestran en el perfil público", async () => {
  await falla(() => guardarTextosPerfil(client, g.usuario_id, "x".repeat(601), ""), /supera 600/, "motivo largo");
  await guardarTextosPerfil(client, g.usuario_id, "  Bailamos para cuidar el barrio  ", "");
  const p = await perfilOrganizacion(client, g.id);
  eq(p.motivo, "Bailamos para cuidar el barrio", "motivo");
  eq(p.actividades, null, "actividades vacías = null");
  eq(p.fotoId, foto1, "foto en perfil");
  eq(p.campanas.length > 0, true, "campañas");
  eq(typeof p.campanas[0].evidenciasAprobadas, "number", "evidencias por campaña");
});
await check("el perfil no expone datos personales", async () => {
  const p = JSON.stringify(await perfilOrganizacion(client, g.id));
  eq(/contacto|secreto/i.test(p), false, "datos personales");
});

const fallos = resultados.filter(([ok]) => !ok);
for (const [ok, n] of resultados) console.log(`${ok ? "OK  " : "FALLA"} ${n}`);
console.log(`\n${resultados.length - fallos.length}/${resultados.length} pruebas pasaron`);
process.exit(fallos.length ? 1 : 0);
