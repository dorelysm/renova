"use client";

import { useEffect } from "react";
import type { PollarClient } from "@pollar/core";
import { PollarProvider } from "@pollar/react";
import "@pollar/react/styles.css";
import { rechazarPendientes } from "./cliente";

function Listo({ onListo }: { onListo: () => void }) {
  useEffect(() => onListo(), [onListo]);
  return null;
}

// Monta el proveedor que muestra la confirmación de firma de Pollar.
export default function PanelDonar({ client, onListo }: { client: PollarClient; onListo: () => void }) {
  useEffect(() => () => rechazarPendientes(client), [client]);
  return (
    <PollarProvider client={client}>
      <Listo onListo={onListo} />
    </PollarProvider>
  );
}
