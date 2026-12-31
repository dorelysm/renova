# Plan de mejora de Renova (trabajo local)

**Objetivo:** cerrar el feedback del jurado y los pendientes. **Sin fecha:** va por orden de prioridad.
**Regla:** nada sale de este equipo (sin push, PR, issues ni Railway). Sí se usan Stellar testnet y Trustless Work.
**Base:** revisión del 30-dic-2026. Tamaño: P (horas), M (1 a 2 días), G (más de 2 días); son estimaciones.

## Entorno local

```powershell
docker compose up -d --build
```

- App: http://localhost:3001 (el 3000 lo usa otro proyecto). Usar `localhost`, no la IP.
- Base de datos y almacenamiento (MinIO) locales; no tocan Railway.
- Wallets y `AUTH_SECRET` en `.env.docker` (ignorado por git). Tras editarlo: `docker compose up -d` (`restart` no lo relee).
- Los datos `SIMULADO-` no existen en la cadena: sus enlaces y evidencias no abren.
- Falta `SEED_GRUPO2_WALLET` y `SEED_DONADOR2_WALLET`: por eso no hay campaña "Tambores" lista para aprobar ni donante pendiente.

## Fase 1. Lo que hoy puede dar una impresión falsa o fallar en vivo

### 1.1 Decir la verdad sobre el Fondo de RS (P): **hecho en local (30-dic)**
- La pantalla de donar, la campaña y el README dicen que el aporte queda retenido en el escrow y que el destino al Fondo está en desarrollo. Cancelar y mover fondos sigue en 4.1.
- **Problema:** el donador acepta que lo no liberado pasa al Fondo de RS, pero no hay forma de cancelar una campaña ni de mover fondos. `README.md` lo presenta como hecho; el SRS lo marca "propuesto".
- **Archivos:** `README.md`, pantalla de donación, `src/lib/dominio/donaciones.ts:277`.
- **Listo cuando:** ningún texto promete algo que el sistema no hace.

### 1.2 Validación del monto de cada aporte: **corregida en local** (30-dic, sin commit)
- **Era:** un donante podía aportar una cantidad mínima y registrar el valor de un hito.
- **Ahora:** se exige la forma exacta `fund_escrow(aportante, datos, monto)` y se comprueba en la red la transferencia (USDC, origen, destino y monto) antes de confirmar, también al reconciliar.
- **Verificado:** pruebas automáticas y los 4 aportes reales de testnet. Falta un aporte nuevo firmado con la wallet (paso 2.1).
- **El código de `main` conserva el fallo** hasta que se suba el cambio. Los aportes de allí se pueden contrastar con "Auditar en la red".

**Pendiente de esta parte (no permite inflar montos):**
| Mejora | Dónde | Tam. |
|---|---|---|
| ~~Un reenvío dudoso puede marcar como fallido un aporte que sí llegó~~ **Corregido en local** | `src/lib/trustless/envio.ts` | - |
| Casos límite que quedan: dos envíos simultáneos; un XDR sin vencimiento que llegue después de 15 min; reintentar tras vencer pide firmar de nuevo sin consultar la red | `aportes/confirmar`, `xdr-escrow.ts` | P |
| Un envío que nunca llegó queda en "Reintentar registro" hasta recargar la página | `src/components/donaciones/Donar.tsx` | P |
| Los aportes que no coinciden quedan pendientes solo con un log, y 50 atascados bloquearían la reconciliación | `src/lib/dominio/donaciones.ts` | M |
| Nada llama solo a la reconciliación | `api/aportes/reconciliar` | P |
| Faltan pruebas de las rutas de confirmar y reconciliar; acotar la espera a Horizon | rutas de aportes, `horizon.ts` | M |
| Validar igual de estricto el despliegue y los pasos de hito. Formas vistas en testnet: `change_milestone_status(contrato, [{evidence, index, status}], firmante)` y `release_milestone_funds(contrato, firmante, dirección, índice)` en Horizon (el contrato no es argumento); `approve_milestone(índice, aprobador)` (visto en el caso del 30-dic). Actualizar el comentario inicial del archivo | `src/lib/stellar/xdr-escrow.ts` | M |

### 1.3 Aprobar solo la evidencia que RS vio (P-M): **hecho en local (30-dic)**
- La aprobación y el rechazo envían los archivos vistos; si cambiaron, se rechaza. No se puede aprobar un archivo que no abre y hay un tope de 50 pendientes por hito. Falta probarlo en el navegador.
- **Problema:** el grupo puede subir archivos mientras RS revisa, y "Aprobar" aprueba todos los pendientes del hito.
- **Archivos:** `src/lib/dominio/evidencias.ts` (`revisarHito`).
- **Listo cuando:** la aprobación envía los ids revisados y, si hay archivos que RS no vio, se rechaza y RS recarga la pantalla.

## Fase 2. Caso completo en testnet (lo que habría puesto en el podio)

**Ya ocurrió una vez, con un hito:** el 21-dic se liberó 1 USDC en testnet (el grupo recibió 0,997 y 0,003 fueron a otra cuenta, al parecer la comisión de Trustless Work). Falta el caso con **todos** los hitos.

Las tres cuentas tienen XLM y trustline de USDC; el donador, unos 226 USDC.

**Antes de empezar:**
- Solo hay 3 wallets. No hay una de RS aparte: la de administrador (`GATM…`) hace también de RS y es la que emite el sello.
- `GATM…` no tiene activadas las banderas de emisor. Hay que configurarlas en `/rs/habilitacion`.
- El sello que hoy tiene el grupo es de un emisor anterior (`GAG7…`). En el caso completo se emite uno nuevo con `GATM…`.

### 2.1 Ejecutar y documentar el recorrido: **hecho en local (30-dic)**
Resultado y transacciones en [`caso-testnet.md`](caso-testnet.md). Los pasos seguidos:
1. RS completa los cursos que falten de "Colectivo demo Atlántico" (hoy "en formación"); el grupo activa el sello; RS lo aprueba.
2. El grupo crea una campaña de 200.000 COP (el mínimo) con 3 hitos; RS la aprueba (crea el escrow) y la publica.
3. El donador verificado aporta hasta el 100 %.
4. Por cada hito: evidencia, firma "completado" del grupo, aprobación y liberación de RS.
5. "Auditar en la red" con todo en "coincide".

- **Registrar:** el hash de cada transacción en `docs/caso-testnet.md`.
- **Listo cuando:** los 3 hitos están liberados y cualquiera puede comprobarlo en el explorador.
- **Depende de:** Trustless Work disponible.

### 2.2 Ancla en especie firmada desde la wallet de administrador (P, issue 56)
- **Listo cuando:** la operación `manageData` de validación y la de entrega se ven en el explorador.

### 2.3 Mostrar la comisión del escrow (P): **hecho en local (30-dic)**
- La auditoría muestra lo que recibió el grupo y la comisión leídos de Stellar; las demás pantallas, un aproximado. Falta verlo con sesión de grupo y de fundación.
- **Problema:** el grupo recibe menos que el monto del hito. Revisar si transparencia, "Auditar en la red" y los textos para donantes lo dicen.
- **Listo cuando:** se ve el monto liberado, la comisión y lo recibido.

### 2.4 Explicar cómo llega una donación: **hecho en local**
- Esquema de 4 pasos en la pantalla de donar, sección en `README.md` y voz en off en `docs/guion-video.md`.
- **Falta:** verlo en el navegador con sesión de donador y que alguien ajeno al equipo lo explique con sus palabras.

## Fase 3. Seguridad y calidad

| # | Mejora | Evidencia | Listo cuando | Tam. |
|---|---|---|---|---|
| 3.1 | Limitar tamaño y frecuencia de subidas (**hecho en local, 30-dic; falta probar la subida desde el formulario**) | `api/imagenes/route.ts:11`, `api/evidencias/subir/route.ts:12` | Un archivo grande se rechaza sin leerlo entero | M |
| 3.2 | IP real en el límite de intentos (**hecho en local, 31-dic; falta comprobar en Railway que sobrescribe `X-Real-IP`**) | `src/lib/auth/seguridad.ts:43` (usa la primera de `X-Forwarded-For`) | No se evade cambiando la cabecera | P |
| 3.3 | Dependencias: `npm audit` reporta vulnerabilidades (15 altas según la auditoría) (**hecho en local, 30-dic; Docker reconstruido y comprobado el 31-dic**) | `package.json` | Altas resueltas o justificadas; **sin** `audit fix --force` | M |
| 3.4 | Verificar TLS de la base fuera de local (**hecho en local, 31-dic; antes de desplegar, confirmar el host de `DATABASE_URL` o cargar `DATABASE_CA_CERT`**) | `src/lib/db.ts:9`, `scripts/lib/connect.mjs:6` | Se valida el certificado | P |
| 3.5 | Cabeceras de seguridad y errores genéricos (**hecho en local, 30-dic; falta probar con sesión en el navegador**) | `next.config.ts`; rutas de habilitación y ancla | Cabeceras presentes; no se devuelve `e.message` | P |
| 3.6 | Privacidad: el donador ve el detalle del lugar (**hecho en local, 31-dic: solo el que él escribió; falta verlo con sesión de donador**) | `src/app/donador/especie/page.tsx:17`; RF-56 lo reserva a grupo y RS | Se ajusta el código o el requisito | P |
| 3.7 | Portada publicada reemplazable sin revisión (**hecho en local, 31-dic: solo cambia en borrador, subida o rechazada; falta verlo con sesión**) | `src/lib/dominio/imagenes.ts:52` | Restringido por estado o revisable | P |
| 3.8 | Un solo comando para todas las pruebas, y CI cuando se quiera subir a GitHub (**`npm test` hecho en local, 31-dic; CI pendiente hasta subir a GitHub**) | 31 scripts `test:*`; no hay `.github` | `npm test` pasa en local | P |
| 3.9 | Docker: `.env*` en subcarpetas, apagado limpio, imágenes fijadas, reemplazo de MinIO archivado (**hecho en local, 31-dic; MinIO se acepta: solo local, escucha en 127.0.0.1 y está fijado por digest; revisar si se expone o guarda evidencias reales**) | `.dockerignore`, `docker-compose.yml` | Hecho o aceptado por ser solo local | P |

## Fase 4. Pendientes funcionales

### 4.1 Cancelación y Fondo de RS (G, hecho y probado en local el 31-dic)
- **Probado en testnet** con cuentas desechables (`scripts/experimento-cancelacion.mjs`; detalle en `docs/trustless-work.md`): RS no puede abrir una disputa; el grupo, o una wallet de disputas separada, sí. Después RS envía el saldo al fondo. Esa prueba usó un token propio en montos mínimos.
- **Hecho (RF-49, RF-50):** RS cancela con motivo una campaña publicada o en ejecución; se bloquean aportes, evidencias y liberaciones; el traslado avanza paso a paso según el saldo real del escrow; cada hash se registra solo al verificarse en la red y se ve en la transparencia.
- **Wallet del fondo:** la de RS (`RENOVA_WALLET_FONDO` permite cambiarla).
- **Límite:** en los escrows ya creados, el grupo debe firmar la disputa; si no lo hace, el dinero queda retenido. Para escrows nuevos, `RENOVA_WALLET_DISPUTAS` (una cuarta wallet, opcional) evita depender del grupo.
- **Probado en la aplicación con wallets reales (31-dic):** campaña cancelada tras una donación de 5 USDC; el grupo firmó la disputa y RS la resolución. En la transacción de testnet `c838dca544bc9993562da81a2e5f9b713774d1d55447d4e319f046911d106562` el fondo recibió 4,985 USDC y 0,015 (0,3 %) fue la comisión; la auditoría pública en la red coincidió 3 de 3.
- **Falta:** confirmar con la fundación el tratamiento legal (SRS, pregunta 19 y nota v0.4); comprobar la comisión al retirar excedentes (`withdraw-remaining-funds`); probar un traslado con más de un hito.

### 4.2 Ingreso con correo o Google (G, integrado y probado en local)
- **Hecho (30-dic):** botón en `/ingresar` para donadores, firma con Pollar según la dirección, avisos de custodia, cierre de sesión; la página de prueba se borró.
- **Probado en el navegador (30-dic):** ingreso, registro, recarga, salida e ingreso con wallet propia.
- **Donación con Pollar probada (30-dic):** 10 USDC confirmados desde la pantalla de donar.
- **Cabecera CSP:** hecha en la fase 3.
- **Modales de Pollar en inglés (31-dic):** la versión 0.12.0 no tiene opción de idioma, solo de estilos. Queda así hasta que Pollar la ofrezca.
- **Idea:** la wallet de [Pollar](https://github.com/pollar-xyz/pollar) es **otra forma de firmar**, no otra identidad: no cambian `usuario.wallet`, la sesión ni los roles. El cambio se concentra en `ConectarWallet.tsx` y `firmarConWallet`, primero solo para donadores.
- **Probado el 30-dic en testnet** (página aislada `/spike/pollar`): el servidor aceptó el desafío firmado; se activó la trustline de USDC; `fund_escrow` firmado sin enviar fue aceptado por el validador (con `skipSponsorship`: sin *fee-bump*).
- **Salida:** según la documentación del paquete, `logout()` revoca la sesión de este dispositivo en el servidor de Pollar, sin garantía si falla la llamada; no comprobado en vivo.
- **No probado:** el modo Live.
- **Configuración en Pollar:** módulo Wallets encendido, clave publicable, origen y URI de redirección de la aplicación.
- **Wallet nueva, resuelto en testnet (30-dic):** con USDC en *Wallets > Tokens*, cuenta de fondeo, modo *Immediate* y 2 XLM iniciales, la wallet nace con 2 XLM y la trustline patrocinada, sin envíos a mano.
- **Pendiente para un donante nuevo:** cómo consigue USDC (en testnet: faucet de Circle) y quién financia la cuenta de fondeo en producción.
- **Solo vale para el modo Test:** en Live las wallets son de Turnkey (cofirmadas o de autocustodia) y firmar puede pedir un cofirmante. Repetir la prueba antes de prometer producción.
- **Siguen pendientes:** el donante también necesita la verificación de RS; el coste de Pollar no está confirmado; la versión va fija (0.12.0) y la clave publicable se lee en el servidor.
- **Custodia:** en modo de prueba Pollar guarda la clave y puede firmar con ella; ya se dice en `/ingresar`, la pantalla de donar y el README.

### 4.3 Limpiar issues (P, solo cuando se decida usar GitHub)
Parecen resueltos en el código y conviene comprobarlos: 98, 100 y 109. Siguen abiertos de verdad: 108 (fase 2; ya hubo una liberación), 56 (2.2), 25 (video). Revisar 102 y 83 (diseño). El 30 (IA) queda fuera.

## Fase 5. Usabilidad

Observado hoy en la app local, sin sesión:

| # | Observación | Mejora | Tam. |
|---|---|---|---|
| 5.1 (**hecho en local, 31-dic**) | "Meta (personas o unidades)" muestra 600.000, igual que el presupuesto (datos simulados). El formulario define meta como personas o unidades; el SRS, como dinero | Alinear la definición y corregir la seed (`scripts/lib/demo-simulado.mjs`) | P |
| 5.2 (**hecho en local, 31-dic**) | El detalle de campaña tiene dos enlaces de volver seguidos en móvil | Dejar uno | P |
| 5.3 (**hecho en local, 31-dic**) | Transparencia dice que cada movimiento enlaza a su transacción, pero los simulados no | Marcarlos visiblemente como simulados | P |
| 5.4 (**hecho en local, 31-dic**) | Se mezclan COP (listado) y USDC (transparencia) | Mostrar ambos con la tasa congelada | P-M |
| 5.5 (**hecho en local, 31-dic**) | Ingresar pide wallet sin guiar a quien no tiene | Guía paso a paso: instalar, testnet, fondear | M |
| 5.6 (**hecho en local, 31-dic**) | Un texto de RS dice que la tasa se congela "al publicar"; es al aprobar | Corregir (`src/app/rs/campanas/AccionesRevision.tsx:35`) | P |

**Falta revisar:** pantallas con sesión (donador, grupo, RS), teclado y contraste. Probar con 3 a 5 personas de la fundación.

## Orden sugerido

1.1 → 1.3 → 2.1 → 2.2 → 2.3 → 2.4 → fase 3 → 5 → 4.1 → 4.2

La demo publicada respondía 404 el 29-dic. Queda fuera por la regla de trabajo local; conviene decidirlo antes de compartir el enlace.

## Dependencias (paso 3.3, 30-dic)

`npm audit`: de 37 avisos (15 altos) a 34 (13 altos).

- **Corregido:** `axios` 1.22.0 (override bajo `@stellar/stellar-sdk`; quitarlo cuando el SDK traiga 1.22 o superior) y `minimatch` 11.0.31. La app usa `feaxios`, no `axios`, así que el override es preventivo.
- **Justificado:** las 13 altas restantes vienen de `es-toolkit` y `zod` 3, que entran por los módulos de WalletConnect y HOT Wallet del kit. La app no los importa. **Deja de valer si se añade alguno de los dos.**
- **Moderadas y bajas pendientes:** entre ellas `semver` (entra por `@stellar/freighter-api`).
- No usar `npm audit fix --force`: propone volver a versiones anteriores del kit, el SDK y Pollar.
