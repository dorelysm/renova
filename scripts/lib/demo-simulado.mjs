// Datos SIMULADOS para ver la plataforma "ya andando" (pruebas internas y demo). Issue #25.
// Se activa solo con SEED_DEMO_SIMULADO=true (además de SEED_DEMO=true). Independiente de la demo en vivo:
// no toca "Ritmo y Reciclaje" ni su campaña, que quedan limpias para recorrer el flujo real en testnet.
//
// Honestidad de los datos: nada de esto existe en la cadena. Todo hash o id on-chain empieza por "SIMULADO-"
// (se reconoce a simple vista y nunca coincide con una transacción real). Las wallets son marcadores sin clave:
// nadie puede iniciar sesión con ellas. Idempotente: si la campaña (grupo + título) ya existe, no se toca.
import { createHash } from "node:crypto";
import { upsertUsuario } from "./db.mjs";

export const PREFIJO = "SIMULADO-";
const TASA = 4000; // COP por USDC, igual que el parámetro por defecto
const ORG = "Semillas del Caribe (simulado)";

// Wallet marcador con forma de clave pública de Stellar (G + 55 caracteres), sin clave privada.
const marcador = (etiqueta) => ("G" + etiqueta.toUpperCase().replace(/[^A-Z2-7]/g, "A")).padEnd(56, "A").slice(0, 56);
const sha = (txt) => createHash("sha256").update(txt).digest("hex");
const hash = (etiqueta) => `${PREFIJO}${etiqueta}`;

const DONADORES = [
  { clave: "FUNDACIONALIANZA", nombre: "Fundación Alianza Verde (simulado)", fundacion: true },
  { clave: "EMPRESAMAREA", nombre: "Marea Logística S.A.S. (simulado)", fundacion: false },
  { clave: "PERSONAANA", nombre: "Ana Restrepo (simulado)", fundacion: false },
];

// hitos: [descripcion, montoCOP, estadoHito]; aportes: [indiceDonador|"real", USDC, anonimo, diasAtras]
const CAMPANAS = [
  {
    titulo: "Huerta comunitaria y compostaje en Soledad",
    descripcion: "Convertimos un lote baldío en una huerta con compostaje de residuos orgánicos del barrio, con jornadas de siembra para niños y niñas.",
    linea: "Conservación", ods: "{11,13}", estado: "en_ejecucion", meta: 60, presupuesto: 1200000, escrow: "A",
    entregables: ["Huerta sembrada", "Composteras instaladas"],
    hitos: [
      ["Adecuación del lote y compra de herramientas", 500000, "liberado"],
      ["Construcción de composteras y semillas", 400000, "evidencia_enviada"],
      ["Jornada comunitaria de siembra y cosecha", 300000, "pendiente"],
    ],
    aportes: [[0, 150, false, 20], [1, 100, false, 18], [2, 50, true, 15]],
    evidencias: [
      [1, "Fotos del lote limpio y herramientas compradas (sin rostros)", "aprobada", 14],
      [1, "Factura de compra de herramientas", "aprobada", 14],
      [2, "Composteras terminadas, fotos sin rostros de menores", "enviada", 2],
    ],
    certificados: [0, 1],
    historial: ["borrador", "subida", "en_revision", "aprobada", "publicada", "en_ejecucion"],
  },
  {
    titulo: "Biblioteca móvil de reciclaje",
    descripcion: "Una bicicleta-biblioteca hecha con material reciclado que lleva libros y talleres de reciclaje a las veredas.",
    linea: "Desarrollo territorial", ods: "{4,17}", estado: "completada", meta: 150, presupuesto: 800000, escrow: "B",
    entregables: ["Bicicleta-biblioteca", "Colección de 150 libros"],
    hitos: [
      ["Construcción de la bicicleta-biblioteca", 400000, "liberado"],
      ["Colección de libros y primer recorrido", 400000, "liberado"],
    ],
    aportes: [[0, 120, false, 40], [1, 80, false, 38]],
    evidencias: [
      [1, "Bicicleta terminada, fotos del taller (sin rostros)", "aprobada", 30],
      [2, "Recorrido inaugural y listado de libros", "aprobada", 20],
    ],
    certificados: [0, 1],
    historial: ["borrador", "subida", "en_revision", "aprobada", "publicada", "en_ejecucion", "completada"],
  },
  {
    titulo: "Uniformes y balones para la escuela de fútbol del barrio",
    descripcion: "Uniformes elaborados con tela reciclada y balones para 40 niños y niñas que entrenan en la cancha comunitaria.",
    linea: "Desarrollo territorial", ods: "{4,11}", estado: "publicada", meta: 40, presupuesto: 600000, escrow: "C",
    entregables: ["40 uniformes", "10 balones"],
    hitos: [
      ["Compra de tela y confección de uniformes", 400000, "pendiente"],
      ["Compra de balones y entrega", 200000, "pendiente"],
    ],
    aportes: [[1, 40, false, 6], [2, 20, false, 4]],
    evidencias: [],
    certificados: [],
    historial: ["borrador", "subida", "en_revision", "aprobada", "publicada"],
  },
  {
    titulo: "Taller de lutería con residuos",
    descripcion: "Taller para construir instrumentos musicales con materiales reciclados y formar una banda infantil.",
    linea: "Turismo sostenible", ods: "{4,11}", estado: "subida", meta: 12, presupuesto: 500000, escrow: null,
    entregables: ["12 instrumentos"],
    hitos: [["Materiales y herramientas", 250000, "pendiente"], ["Taller y presentación", 250000, "pendiente"]],
    aportes: [], evidencias: [], certificados: [],
    historial: ["borrador", "subida"],
  },
  {
    titulo: "Reciclaje textil para mujeres cabeza de hogar",
    descripcion: "Recolección de textiles para confeccionar bolsos y venderlos en una feria local.",
    linea: "Economía circular", ods: "{12,17}", estado: "rechazada", meta: 25, presupuesto: 400000, escrow: null,
    entregables: ["Bolsos confeccionados"],
    hitos: [["Recolección y diseño", 400000, "pendiente"]],
    aportes: [], evidencias: [], certificados: [],
    historial: ["borrador", "subida", "en_revision", "rechazada"],
    comentarioFinal: "Falta detallar entregables medibles y un segundo hito intermedio. Ajusta y vuelve a enviar.",
  },
];

const COMENTARIOS = {
  borrador: "Campaña creada por el grupo.",
  subida: "Campaña completa, enviada a la fundación.",
  en_revision: "La fundación inicia la revisión.",
  aprobada: "Campaña aprobada por la fundación.",
  publicada: "Campaña publicada para recibir donaciones.",
  en_ejecucion: "Meta alcanzada: la campaña pasa a ejecución.",
  completada: "Todos los hitos fueron liberados",
  rechazada: null,
};

const dias = (n) => String(n);

async function crearDonadores(client, rsId) {
  const ids = [];
  for (const d of DONADORES) {
    const usuarioId = await upsertUsuario(client, "donador", marcador(d.clave), d.nombre);
    await client.query(
      `INSERT INTO donador (usuario_id, nombre_o_razon_social, es_fundacion, estado_verificacion, verificado_por)
       VALUES ($1, $2, $3, 'verificado', $4) ON CONFLICT (usuario_id) DO NOTHING`,
      [usuarioId, d.nombre, d.fundacion, rsId],
    );
    ids.push((await client.query("SELECT id FROM donador WHERE usuario_id = $1", [usuarioId])).rows[0].id);
  }
  return ids;
}

/** Reparte `total` entre aportes en proporción a su monto; redondeo a 6 decimales y el resto sobre el mayor. */
function repartir(total, aportes) {
  const suma = aportes.reduce((s, a) => s + a.monto, 0);
  const partes = aportes.map((a) => ({ ...a, parte: Math.round((a.monto / suma) * total * 1e6) / 1e6 }));
  const resto = Math.round((total - partes.reduce((s, p) => s + p.parte, 0)) * 1e6) / 1e6;
  const mayor = partes.reduce((m, p) => (p.monto > m.monto ? p : m), partes[0]);
  mayor.parte = Math.round((mayor.parte + resto) * 1e6) / 1e6;
  return partes;
}

async function sembrarCampana(client, c, { grupoId, userId, rsId, donadorIds, donadorRealId }) {
  const enEjecucionOMas = ["en_ejecucion", "completada"].includes(c.estado);
  const publica = ["publicada", "en_ejecucion", "completada"].includes(c.estado);
  const tasa = publica ? TASA : null;
  const { rows } = await client.query(
    `INSERT INTO campana (grupo_id, titulo, descripcion, meta, presupuesto, estado, linea_tematica, ods,
                          escrow_id, escrow_tx_hash, publicada_en, plazo_financiacion, tasa_cop_usdc)
     VALUES ($1,$2,$3,$12,$4,$5,$6,$7,$8,$9,
             CASE WHEN $10::boolean THEN now() - interval '25 days' END,
             CASE WHEN $10::boolean THEN now() + interval '30 days' END, $11)
     RETURNING id`,
    [grupoId, c.titulo, c.descripcion, c.presupuesto, c.estado, c.linea, c.ods,
      c.escrow ? hash(`ESCROW-${c.escrow}`) : null, c.escrow ? hash(`ESCROW-TX-${c.escrow}`) : null, publica, tasa, c.meta],
  );
  const campanaId = rows[0].id;

  // Historial: una fila por paso, repartidas en el tiempo.
  for (let i = 0; i < c.historial.length; i++) {
    const nuevo = c.historial[i];
    const comentario = nuevo === "rechazada" ? c.comentarioFinal : COMENTARIOS[nuevo];
    const actor = ["borrador", "subida"].includes(nuevo) ? userId : rsId;
    await client.query(
      `INSERT INTO historial_estado (campana_id, estado_anterior, estado_nuevo, comentario, usuario_id, fecha)
       VALUES ($1,$2,$3,$4,$5, now() - ($6 || ' days')::interval)`,
      [campanaId, i ? c.historial[i - 1] : null, nuevo, comentario, actor, dias(60 - i * 3)],
    );
  }

  const entregableIds = [];
  for (const d of c.entregables) {
    entregableIds.push((await client.query("INSERT INTO entregable (campana_id, descripcion) VALUES ($1,$2) RETURNING id", [campanaId, d])).rows[0].id);
  }

  const hitoIds = [];
  for (let i = 0; i < c.hitos.length; i++) {
    const [descripcion, monto, estado] = c.hitos[i];
    const liberado = estado === "liberado";
    const aprobado = ["aprobado", "liberado"].includes(estado);
    const h = await client.query(
      `INSERT INTO hito (campana_id, orden, descripcion, monto, estado, release_tx_hash, liberado_en, aprobado_por)
       VALUES ($1,$2,$3,$4,$5,$6, CASE WHEN $7::boolean THEN now() - ($8 || ' days')::interval END, $9) RETURNING id`,
      [campanaId, i + 1, descripcion, monto, estado, liberado ? hash(`LIBERACION-${c.escrow}-${i + 1}`) : null,
        liberado, dias(12 - i * 4), aprobado ? rsId : null],
    );
    hitoIds.push(h.rows[0].id);
  }

  // Aportes confirmados (USDC). Índice 0..2 = donadores simulados; "real" = donador verificado de la demo en vivo.
  const aporteIds = [];
  for (let i = 0; i < c.aportes.length; i++) {
    const [quien, monto, anonimo, atras] = c.aportes[i];
    const donadorId = quien === "real" ? donadorRealId : donadorIds[quien];
    if (!donadorId) continue;
    const a = await client.query(
      `INSERT INTO aporte (campana_id, donador_id, monto_usdc, tx_hash, anonimo, estado, fecha)
       VALUES ($1,$2,$3,$4,$5,'confirmado', now() - ($6 || ' days')::interval) RETURNING id`,
      [campanaId, donadorId, String(monto), hash(`APORTE-${c.escrow}-${i + 1}`), anonimo, dias(atras)],
    );
    aporteIds.push({ id: a.rows[0].id, monto, indice: i });
  }

  // Atribución congelada de los hitos liberados (misma regla que liberacion.ts: reparto proporcional exacto).
  if (aporteIds.length) {
    const presupuestoUsdc = c.presupuesto / TASA;
    for (let i = 0; i < c.hitos.length; i++) {
      if (c.hitos[i][2] !== "liberado") continue;
      const esUltimo = i === c.hitos.length - 1;
      const previos = c.hitos.slice(0, -1).reduce((s, h) => s + h[1] / TASA, 0);
      const montoHito = esUltimo ? presupuestoUsdc - previos : c.hitos[i][1] / TASA;
      for (const p of repartir(montoHito, aporteIds)) {
        if (p.parte <= 0) continue;
        await client.query("INSERT INTO atribucion (aporte_id, hito_id, monto_atribuido) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",
          [p.id, hitoIds[i], String(p.parte)]);
      }
    }
  }

  // Evidencias. El archivo no existe en el bucket: la clave es un marcador (el enlace de descarga no abrirá nada).
  for (const [orden, descripcion, estado, atras] of c.evidencias) {
    const aprobada = estado === "aprobada";
    await client.query(
      `INSERT INTO evidencia (hito_id, archivo_key, sha256, descripcion, cumple_privacidad, estado, revisor_id, fecha)
       VALUES ($1,$2,$3,$4,$5,$6,$7, now() - ($8 || ' days')::interval)`,
      [hitoIds[orden - 1], `simulado/${campanaId}/hito-${orden}-${sha(descripcion).slice(0, 8)}.pdf`, sha(descripcion),
        descripcion, aprobada, estado, aprobada ? rsId : null, dias(atras)],
    );
  }

  // Certificados de donación (sin archivo: solo el registro que usan las vistas).
  for (const idx of c.certificados) {
    const a = aporteIds.find((x) => x.indice === idx);
    if (!a) continue;
    await client.query(
      `INSERT INTO certificado_donacion (aporte_id, tx_hash, emitido_por) VALUES ($1,$2,$3) ON CONFLICT (aporte_id) DO NOTHING`,
      [a.id, hash(`APORTE-${c.escrow}-${idx + 1}`), rsId],
    );
  }
  return { campanaId, entregableIds, enEjecucionOMas };
}

const ESPECIE = [
  // [donadorIdx, descripcion, categoria, cantidad, valor, estado, entregableIdx, atrasDias]
  [0, "Palas, azadones y carretillas usadas en buen estado", "Herramientas", 8, 600000, "entregada", 0, 22],
  [1, "Sacos de tierra negra y abono orgánico", "Insumos", 30, 450000, "en_transito", 0, 6],
  [2, "Semillas de hortalizas y plántulas", "Insumos", 200, 120000, "registrada", 0, 1],
];
const RUTA = { registrada: ["registrada"], en_transito: ["registrada", "validada", "en_transito"], entregada: ["registrada", "validada", "en_transito", "entregada"] };

async function sembrarEspecie(client, { campanaId, entregableIds, donadorIds, rsId, userId }) {
  for (const [dIdx, descripcion, categoria, cantidad, valor, estado, eIdx, atras] of ESPECIE) {
    const e = await client.query(
      `INSERT INTO donacion_especie (campana_id, donador_id, entregable_id, descripcion, categoria, cantidad, valor_estimado,
                                     valor_validado, estado, municipio, municipio_codigo, creada_en,
                                     recepcion_confirmada_por, recepcion_confirmada_en)
       VALUES ($1,$2,$3,$4,$5,$6,$7, $8, $9,'Soledad','08758', now() - ($10 || ' days')::interval, $11,
               CASE WHEN $11::uuid IS NOT NULL THEN now() - interval '1 day' END) RETURNING id`,
      [campanaId, donadorIds[dIdx], entregableIds[eIdx], descripcion, categoria, cantidad, valor,
        estado === "registrada" ? null : valor, estado, dias(atras), estado === "entregada" ? userId : null],
    );
    const zona = { registrada: "Barranquilla", validada: "Barranquilla", en_transito: "En ruta a Soledad", entregada: "Soledad" };
    for (let i = 0; i < RUTA[estado].length; i++) {
      const paso = RUTA[estado][i];
      await client.query(
        `INSERT INTO movimiento_custodia (donacion_id, estado, zona, nota, usuario_id, fecha)
         VALUES ($1,$2,$3,$4,$5, now() - ($6 || ' days')::interval)`,
        [e.rows[0].id, paso, zona[paso], `Movimiento simulado: ${paso}.`, paso === "entregada" ? userId : rsId,
          dias(Math.max(atras - i * 3, 0))],
      );
    }
  }
}

export async function seedDemoSimulado(client, { env, warn, rsId }) {
  const resumen = { campanas: [], omitidas: [] };
  if (!rsId) {
    warn("Demo simulado: falta el usuario RS (SEED_RS_WALLET); no se crea nada.");
    return resumen;
  }
  await client.query("SELECT pg_advisory_xact_lock(727276)"); // serializa arranques simultáneos

  const userId = await upsertUsuario(client, "grupo", marcador("SEMILLASCARIBE"), "Responsable Semillas del Caribe (simulado)");
  await client.query(
    `INSERT INTO grupo (usuario_id, nombre_organizacion, estado_habilitacion, aprobado_en, aprobado_por)
     VALUES ($1,$2,'habilitado', now() - interval '90 days', $3) ON CONFLICT (usuario_id) DO NOTHING`,
    [userId, ORG, rsId],
  );
  const grupoId = (await client.query("SELECT id FROM grupo WHERE usuario_id = $1", [userId])).rows[0].id;
  for (const c of (await client.query("SELECT id FROM curso")).rows) {
    await client.query(
      `INSERT INTO progreso_curso (grupo_id, curso_id, completado, fecha, marcado_por)
       VALUES ($1,$2,true, now() - interval '100 days', $3) ON CONFLICT (grupo_id, curso_id) DO NOTHING`,
      [grupoId, c.id, rsId],
    );
  }
  await client.query(
    `INSERT INTO sello (grupo_id, asset_code, emisor, estado, tx_hash)
     VALUES ($1,'RENOVA',$2,'vigente',NULL) ON CONFLICT (grupo_id) DO NOTHING`,
    [grupoId, env.RENOVA_ISSUER || env.SEED_RS_WALLET || marcador("EMISOR")],
  );
  await client.query(
    `INSERT INTO portafolio (grupo_id, descripcion, linea_tematica, historia_impacto)
     VALUES ($1,$2,'Economía circular',$3) ON CONFLICT (grupo_id) DO NOTHING`,
    [grupoId, "Colectivo juvenil (datos simulados) que convierte residuos en proyectos comunitarios.",
      "Datos simulados para demostración: 3 proyectos ejecutados con trazabilidad en testnet."],
  );

  const donadorIds = await crearDonadores(client, rsId);
  // Si la demo en vivo tiene al donador verificado, también aparece con un aporte simulado (para probar sus vistas).
  const realWallet = env.SEED_DONADOR_WALLET;
  const donadorRealId = realWallet
    ? (await client.query(
        `SELECT d.id FROM donador d JOIN usuario u ON u.id = d.usuario_id WHERE u.wallet = $1 AND d.estado_verificacion = 'verificado'`,
        [realWallet],
      )).rows[0]?.id ?? null
    : null;

  let huerta = null;
  for (const c of CAMPANAS) {
    const ya = await client.query("SELECT id FROM campana WHERE grupo_id = $1 AND titulo = $2", [grupoId, c.titulo]);
    if (ya.rows.length) {
      resumen.omitidas.push(c.titulo);
      continue;
    }
    // La campaña publicada (sin hitos liberados) suma un aporte del donador verificado de la demo en vivo.
    const camp = c.estado === "publicada" && donadorRealId ? { ...c, aportes: [...c.aportes, ["real", 15, false, 2]] } : c;
    const r = await sembrarCampana(client, camp, { grupoId, userId, rsId, donadorIds, donadorRealId });
    if (c.titulo.startsWith("Huerta")) huerta = r;
    resumen.campanas.push(c.titulo);
  }
  if (huerta) await sembrarEspecie(client, { campanaId: huerta.campanaId, entregableIds: huerta.entregableIds, donadorIds, rsId, userId });
  return resumen;
}
