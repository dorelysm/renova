-- #98: necesidades en especie por campaña. El grupo declara qué necesita en especie (descripción, cantidad y valor
-- unitario) y cada donación en especie puede responder a una necesidad. Lo cubierto descuenta de lo que falta.
-- El escrow (dinero) no cambia: las necesidades en especie nunca mueven USDC.

CREATE TABLE IF NOT EXISTS necesidad_especie (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campana_id uuid NOT NULL REFERENCES campana(id),
  orden int NOT NULL,
  descripcion text NOT NULL,
  cantidad numeric NOT NULL CHECK (cantidad > 0),
  valor_unitario numeric NOT NULL CHECK (valor_unitario > 0),
  UNIQUE (campana_id, orden)
);
CREATE INDEX IF NOT EXISTS idx_necesidad_especie_campana_id ON necesidad_especie(campana_id);

ALTER TABLE donacion_especie
  ADD COLUMN IF NOT EXISTS necesidad_id uuid REFERENCES necesidad_especie(id);
CREATE INDEX IF NOT EXISTS idx_donacion_especie_necesidad_id ON donacion_especie(necesidad_id);
