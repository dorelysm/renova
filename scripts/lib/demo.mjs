// Datos demo adicionales (issue #25). Idempotente: nunca duplica ni reinicia estados avanzados.
// No se siembran aportes, atribuciones, escrows, certificados ni evidencias: salen del flujo real en testnet.
import { upsertUsuario } from "./db.mjs";

const TITULO_CAMPANA = "Tambores y equipo de sonido para Ritmo y Reciclaje";
const HITOS = [
  [1, "Compra de los tambores", 500000],
  [2, "Compra del equipo de sonido", 250000],
  [3, "Ensayo y presentación comunitaria con jornada de recolección", 250000],
];

async function seedDonador(client, { rol, wallet, nombre, estado, esFundacion, verificadoPor }) {
  const usuarioId = await upsertUsuario(client, rol, wallet, nombre);
  const { rowCount } = await client.query(
    `INSERT INTO donador (usuario_id, nombre_o_razon_social, es_fundacion, estado_verificacion, verificado_por)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (usuario_id) DO NOTHING`,
    [usuarioId, nombre, esFundacion, estado, estado === "verificado" ? verificadoPor : null],
  );
  return rowCount > 0;
}

export async function seedDemo(client, { env, warn, rsId }) {
  const resumen = { creados: [], omitidos: [] };
  await client.query("SELECT pg_advisory_xact_lock(727275)"); // serializa arranques simultáneos
  if (!rsId) return resumen; // la seed base ya avisa que falta el usuario RS
  const faltan = ["SEED_GRUPO2_WALLET", "SEED_DONADOR_WALLET", "SEED_DONADOR2_WALLET"].filter((v) => !env[v]);
  if (faltan.length) warn(`Demo incompleto: faltan ${faltan.join(", ")}.`);
  const ok = (x) => resumen.creados.push(x);
  const skip = (x) => resumen.omitidos.push(x);

  // 1) Grupo "Ritmo y Reciclaje", habilitado.
  const wallet2 = env.SEED_GRUPO2_WALLET;
  if (!wallet2) {
    skip("grupo2");
  } else {
    const userId = await upsertUsuario(client, "grupo", wallet2, "Responsable Ritmo y Reciclaje");
    const g = await client.query(
      `INSERT INTO grupo (usuario_id, nombre_organizacion, estado_habilitacion, aprobado_en, aprobado_por)
       VALUES ($1, 'Ritmo y Reciclaje', 'habilitado', now(), $2)
       ON CONFLICT (usuario_id) DO NOTHING`,
      [userId, rsId],
    );
    if (g.rowCount > 0) ok("grupo2");
    const { rows } = await client.query("SELECT id, estado_habilitacion FROM grupo WHERE usuario_id = $1", [userId]);
    const grupoId = rows[0].id;
    // Sello y campaña solo si el grupo se creó ahora o sigue habilitado (nunca en_formacion/listo/revocado).
    const habilitado = g.rowCount > 0 || rows[0].estado_habilitacion === "habilitado";
    const { rows: cursos } = await client.query("SELECT id FROM curso");
    for (const c of cursos) {
      await client.query(
        `INSERT INTO progreso_curso (grupo_id, curso_id, completado, fecha, marcado_por)
         VALUES ($1, $2, true, now(), $3)
         ON CONFLICT (grupo_id, curso_id) DO NOTHING`,
        [grupoId, c.id, rsId],
      );
    }
    // La fila de sello es solo una precondición en BD. La verificación on-chain (/verificar) muestra el
    // estado real de la cadena, que proviene de hacer la habilitación en vivo con el primer grupo demo.
    // tx_hash queda NULL: no se inventan hashes.
    const emisor = env.RENOVA_ISSUER || env.SEED_RS_WALLET;
    if (habilitado && emisor) {
      await client.query(
        `INSERT INTO sello (grupo_id, asset_code, emisor, estado, tx_hash)
         VALUES ($1, 'RENOVA', $2, 'vigente', NULL)
         ON CONFLICT (grupo_id) DO NOTHING`,
        [grupoId, emisor],
      );
    }

    // 2) Campaña en revisión.
    const { rows: ya } = await client.query("SELECT id FROM campana WHERE grupo_id = $1 LIMIT 1", [grupoId]);
    if (habilitado && ya.length === 0) {
      const { rows: c } = await client.query(
        `INSERT INTO campana (grupo_id, titulo, descripcion, meta, presupuesto, estado, linea_tematica, ods)
         VALUES ($1, $2, $3, 30, 1000000, 'en_revision', 'Economía circular', '{4,11,12}')
         RETURNING id`,
        [
          grupoId,
          TITULO_CAMPANA,
          "Niños y niñas que bailan mientras recogen residuos en su comunidad necesitan tambores y un equipo de sonido para sostener sus ensayos y jornadas de recolección.",
        ],
      );
      const campanaId = c[0].id;
      for (const d of ["Tambores", "Equipo de sonido"]) {
        await client.query("INSERT INTO entregable (campana_id, descripcion) VALUES ($1, $2)", [campanaId, d]);
      }
      for (const [orden, descripcion, monto] of HITOS) {
        await client.query(
          `INSERT INTO hito (campana_id, orden, descripcion, monto, estado)
           VALUES ($1, $2, $3, $4, 'pendiente') ON CONFLICT (campana_id, orden) DO NOTHING`,
          [campanaId, orden, descripcion, monto],
        );
      }
      const pasos = [
        [null, "borrador", "Campaña creada por el grupo.", 15],
        ["borrador", "subida", "Campaña completa, enviada a la fundación.", 10],
        ["subida", "en_revision", "La fundación inicia la revisión.", 5],
      ];
      for (const [ant, nuevo, comentario, minAtras] of pasos) {
        await client.query(
          `INSERT INTO historial_estado (campana_id, estado_anterior, estado_nuevo, comentario, usuario_id, fecha)
           VALUES ($1, $2, $3, $4, $5, now() - ($6 || ' minutes')::interval)`,
          [campanaId, ant, nuevo, comentario, userId, String(minAtras)],
        );
      }
      ok("campana2");
    } else skip("campana2 (ya existe)");
  }

  // 3) Donadores externos. No se siembra la fundación como donador: las páginas de donador exigen rol 'donador'.
  for (const [envVar, nombre, estado] of [
    ["SEED_DONADOR_WALLET", "Donante Externo Verificado", "verificado"],
    ["SEED_DONADOR2_WALLET", "Donante Pendiente de Verificación", "pendiente"],
  ]) {
    if (!env[envVar]) {
      skip(nombre);
      continue;
    }
    const c = await seedDonador(client, {
      rol: "donador", wallet: env[envVar], nombre, estado, esFundacion: false, verificadoPor: rsId,
    });
    if (c) ok(nombre);
    else skip(`${nombre} (ya existe)`);
  }
  return resumen;
}
