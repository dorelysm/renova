// Vista del donador: sus proyectos apoyados y el uso de su aporte (RF-30, RF-38).
// Funciones sobre un ejecutor {query}, como donadores.ts.
// Las fotos/archivos de evidencia no se sirven aún (RNF-02): nunca se expone archivo_key; las fotos son un seguimiento (RF-38).
export type Consulta = { query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }> };
export type Ejecutor = Consulta;

export type Moneda = "COP" | "USDC";

export type ProyectoApoyado = {
  id: string;
  titulo: string;
  linea: string | null;
  /** Monto a recaudar en `moneda` (USDC si la campaña tiene tasa congelada; si no, COP). */
  meta: number;
  moneda: Moneda;
  /** COP por 1 USDC congelada en la campaña; null si no tiene. */
  tasa: number | null;
  /** Siempre en USDC. */
  aportado: number;
  cancelada: boolean;
};

export type HitoDonador = {
  orden: number;
  descripcion: string;
  estado: string;
  /** Monto del hito en `moneda` de la campaña. */
  monto: number;
  /** Parte del aporte del donador en este hito, siempre en USDC. */
  atribuido: number;
  evidencias: { descripcion: string | null; fecha: Date }[];
};

export type DetalleProyecto = {
  titulo: string;
  descripcion: string | null;
  meta: number;
  moneda: Moneda;
  tasa: number | null;
  aportes: { monto: number; tx_hash: string; fecha: Date; anonimo: boolean }[];
  hitos: HitoDonador[];
};

/** COP -> USDC con la tasa congelada (COP por 1 USDC); null si no hay tasa válida. */
export function aUsdc(montoCop: number, tasa: number | null | undefined): number | null {
  return tasa != null && Number.isFinite(tasa) && tasa > 0 ? montoCop / tasa : null;
}

/** Atribución proporcional (RF-30): hito_usdc * aporteDonador / totalCampana, tope = aporteDonador; 0 si total es 0. */
export function atribuirHito(montoHitoUsdc: number, aporteDonador: number, totalCampana: number): number {
  return totalCampana > 0 ? Math.min(montoHitoUsdc * (aporteDonador / totalCampana), aporteDonador) : 0;
}

const tasaDe = (v: unknown): number | null => (v == null ? null : Number(v));

/** Misma regla que metaUsdc (donaciones.ts): suma de los hitos, o el presupuesto si no hay; en COP si no hay tasa. */
function montoARecaudar(presupuesto: number, hitos: number[], tasa: number | null): number {
  const conv = (cop: number) => {
    const u = aUsdc(cop, tasa);
    return u == null ? cop : Math.round(u * 1e7) / 1e7;
  };
  const partes = hitos.length ? hitos : [presupuesto];
  return Math.round(partes.reduce((s, m) => s + conv(m), 0) * 1e7) / 1e7;
}

/** Un proyecto por fila, con la suma de los aportes confirmados de este donador. */
export async function proyectosDelDonador(ex: Ejecutor, usuarioId: string): Promise<ProyectoApoyado[]> {
  const r = await ex.query(
    `SELECT c.id, c.titulo, c.estado, c.linea_tematica AS linea, c.presupuesto, c.tasa_cop_usdc AS tasa, SUM(a.monto_usdc) AS aportado,
            (SELECT array_agg(h.monto) FROM hito h WHERE h.campana_id = c.id) AS hitos
       FROM aporte a
       JOIN donador d ON d.id = a.donador_id
       JOIN campana c ON c.id = a.campana_id
      WHERE d.usuario_id = $1 AND a.estado = 'confirmado'
      GROUP BY c.id
      ORDER BY MAX(a.fecha) DESC`,
    [usuarioId],
  );
  return r.rows.map((f) => {
    const tasa = tasaDe(f.tasa);
    const conTasa = aUsdc(1, tasa) != null;
    return {
      id: f.id as string,
      titulo: f.titulo as string,
      linea: f.linea as string | null,
      meta: montoARecaudar(Number(f.presupuesto), ((f.hitos as unknown[] | null) ?? []).map(Number), tasa),
      moneda: conTasa ? "USDC" : "COP",
      tasa: conTasa ? tasa : null,
      aportado: Number(f.aportado),
      cancelada: f.estado === "cancelada",
    };
  });
}

/** null si el donador no tiene aportes confirmados en ese proyecto (nunca se ven los de otros, RF-38). */
export async function detalleDelDonador(ex: Ejecutor, usuarioId: string, campanaId: string): Promise<DetalleProyecto | null> {
  const aportes = (await ex.query(
    `SELECT a.id, a.monto_usdc, a.tx_hash, a.fecha, a.anonimo
       FROM aporte a JOIN donador d ON d.id = a.donador_id
      WHERE d.usuario_id = $1 AND a.campana_id = $2 AND a.estado = 'confirmado'
      ORDER BY a.fecha DESC`,
    [usuarioId, campanaId],
  )).rows;
  if (!aportes.length) return null;

  const c = (await ex.query(
    "SELECT titulo, descripcion, presupuesto, tasa_cop_usdc AS tasa FROM campana WHERE id = $1", [campanaId],
  )).rows[0];
  if (!c) return null;
  const tasa = tasaDe(c.tasa);
  const moneda: Moneda = aUsdc(1, tasa) != null ? "USDC" : "COP";
  const conv = (cop: number) => aUsdc(cop, tasa) ?? cop;

  const total = Number((await ex.query(
    "SELECT COALESCE(SUM(monto_usdc), 0) AS t FROM aporte WHERE campana_id = $1 AND estado = 'confirmado'", [campanaId],
  )).rows[0].t);
  const mio = aportes.reduce((s, a) => s + Number(a.monto_usdc), 0);

  const [rh, rr, re] = await Promise.all([
    ex.query("SELECT id, orden, descripcion, monto, estado FROM hito WHERE campana_id = $1 ORDER BY orden", [campanaId]),
    // Atribución congelada al liberar (USDC): por hito, la parte de este donador y cuántas filas hay en total.
    ex.query(
      `SELECT hito_id, COALESCE(SUM(monto_atribuido) FILTER (WHERE aporte_id = ANY($1::uuid[])), 0) AS m, count(*) AS n
         FROM atribucion WHERE hito_id IN (SELECT id FROM hito WHERE campana_id = $2) GROUP BY hito_id`,
      [aportes.map((a) => a.id), campanaId],
    ),
    ex.query(
      `SELECT e.hito_id, e.descripcion, e.fecha FROM evidencia e JOIN hito h ON h.id = e.hito_id
        WHERE h.campana_id = $1 AND e.estado = 'aprobada' AND e.cumple_privacidad ORDER BY e.fecha`,
      [campanaId],
    ),
  ]);
  const hitos = rh.rows;
  const registradas = rr.rows;
  const ev = re.rows;

  return {
    titulo: c.titulo as string,
    descripcion: c.descripcion as string | null,
    meta: montoARecaudar(Number(c.presupuesto), hitos.map((h) => Number(h.monto)), tasa),
    moneda,
    tasa: moneda === "USDC" ? tasa : null,
    aportes: aportes.map((a) => ({ monto: Number(a.monto_usdc), tx_hash: a.tx_hash as string, fecha: a.fecha as Date, anonimo: a.anonimo as boolean })),
    hitos: hitos.map((h) => {
      const monto = Number(h.monto);
      const hitoUsdc = aUsdc(monto, tasa);
      // Solo hitos liberados reparten fondos. Por hito: si tiene filas en atribucion (congeladas al liberar)
      // se usan solo ellas; si no (liberado antes de congelar), respaldo proporcional al total actual (requiere tasa).
      let atribuido = 0;
      if (h.estado === "liberado") {
        const fila = registradas.find((r) => r.hito_id === h.id);
        if (fila) atribuido = Number(fila.m);
        else if (hitoUsdc != null) atribuido = Math.round(atribuirHito(hitoUsdc, mio, total) * 1e6) / 1e6;
      }
      return {
        orden: h.orden as number,
        descripcion: h.descripcion as string,
        estado: h.estado as string,
        monto: conv(monto),
        atribuido,
        evidencias: ev.filter((e) => e.hito_id === h.id).map((e) => ({ descripcion: e.descripcion as string | null, fecha: e.fecha as Date })),
      };
    }),
  };
}

// ---- Aportes que aún no están confirmados (RNF-12) ----

export type AporteEnProceso = {
  id: string;
  campanaId: string;
  campana: string;
  monto: number;
  estado: "pendiente" | "fallido";
  fecha: Date;
  txHash: string;
};

/**
 * Aportes del donador que no están confirmados: 'pendiente' (se está esperando a la red) y 'fallido'
 * (la red lo rechazó; no se cobró). Solo los del propio donador. Los fallidos más viejos de 7 días no se muestran.
 */
export async function aportesEnProceso(ex: Ejecutor, usuarioId: string, ahora: Date = new Date()): Promise<AporteEnProceso[]> {
  const r = await ex.query(
    `SELECT a.id, a.campana_id, c.titulo, a.monto_usdc, a.estado, a.fecha, a.tx_hash
       FROM aporte a
       JOIN donador d ON d.id = a.donador_id
       JOIN campana c ON c.id = a.campana_id
      WHERE d.usuario_id = $1
        AND (a.estado = 'pendiente' OR (a.estado = 'fallido' AND a.fecha > $2::timestamptz - interval '7 days'))
      ORDER BY a.fecha DESC`,
    [usuarioId, ahora.toISOString()],
  );
  return r.rows.map((f) => ({
    id: f.id as string, campanaId: f.campana_id as string, campana: f.titulo as string,
    monto: Number(f.monto_usdc), estado: f.estado as "pendiente" | "fallido", fecha: f.fecha as Date, txHash: f.tx_hash as string,
  }));
}
