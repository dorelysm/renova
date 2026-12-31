-- Cancelación de campañas y traslado de lo no liberado al Fondo de RS (RF-49, RF-50).

CREATE TABLE cancelacion (
  campana_id uuid PRIMARY KEY REFERENCES campana(id),
  categoria text NOT NULL CHECK (categoria IN ('plazo_vencido','detenida','evidencia_rechazada')),
  -- Privada: nunca se muestra en vistas públicas, de donador ni de grupo.
  nota text,
  usuario_id uuid NOT NULL REFERENCES usuario(id),
  creada_en timestamptz NOT NULL DEFAULT now()
);

-- Solo traslados confirmados en la red.
CREATE TABLE transferencia_fondo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campana_id uuid NOT NULL REFERENCES campana(id),
  -- Índice (base 0) del hito resuelto; NULL = retiro del sobrante.
  hito_index int,
  -- USDC que salió del escrow (bruto: la comisión del protocolo se descuenta de lo que recibe el destino).
  monto numeric NOT NULL CHECK (monto > 0),
  destino text NOT NULL,
  tx_hash text NOT NULL UNIQUE,
  usuario_id uuid NOT NULL REFERENCES usuario(id),
  creada_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_transferencia_fondo_campana_id ON transferencia_fondo(campana_id);
