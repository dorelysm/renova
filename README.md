# Renova

**Donaciones que se pueden seguir hasta lo que financiaron.** Renova lleva a una organización comunitaria del Atlántico (Colombia) **de la capacitación al financiamiento**: cada donación queda retenida en un escrow sobre Stellar y solo se libera cuando la fundación aprueba la evidencia de cada hito.

Proyecto del reto *Renova · Bloque Solidario* (QuillaBlocks × Reciclando Sonrisas). Hoy Renova funciona solo en local (Stellar testnet y USDC de prueba) y está preparado para desplegarse.

## El reto

Reciclando Sonrisas (RS) es una fundación del Atlántico que fortalece a grupos comunitarios de base: grupos de barrio, colectivos ambientales, iniciativas de ecoturismo y artesanías. El reto pide una plataforma que acompañe a esos grupos desde su formación hasta recibir fondos para una iniciativa concreta, y que permita **demostrar que cada peso se ejecutó**, usando la testnet de Stellar.

El problema de fondo es de confianza: quien dona a una organización pequeña no sabe si el dinero llega ni en qué se usa, y la organización no tiene cómo demostrar su trabajo. Renova ata cada aporte a hitos y a evidencia verificable, sin poner datos personales en la cadena. La idea se inspira en lo que el Programa Mundial de Alimentos describe de su plataforma Building Blocks (registros verificables que evitan gastos duplicados de ayuda), aplicada a la donación con trazabilidad.

## Qué es Renova y cómo funciona

1. **Fortalecimiento:** Reciclando Sonrisas marca los cursos completados por cada grupo beneficiario.
2. **Habilitación:** al completar todos los cursos, el grupo recibe el **Sello Renova**, un activo en Stellar que cualquiera puede verificar.
3. **Campaña:** el grupo propone su proyecto (meta, presupuesto, entregables e hitos de pago), lo clasifica por línea temática y ODS de la fundación (opcional) y la fundación lo aprueba.
4. **Donación protegida:** los aportes quedan en un escrow y se liberan por hito cuando el grupo sube evidencia y la fundación la aprueba.
5. **Transparencia:** donantes y fundación ven cuánto entró, cuánto se liberó y con qué evidencia.
6. **Perfil público:** cada grupo tiene una página con su foto, por qué lo hace, qué hace y sus campañas (portada, estado, hitos liberados y evidencias aprobadas).
7. **Donaciones en especie:** además de USDC, un donador verificado puede registrar bienes; RS los valida, el grupo confirma la recepción con evidencia y RS puede anclar en la cadena solo una etiqueta y un hash.

Ningún dato personal va a la blockchain: solo direcciones de wallet, montos, hashes de evidencia y el sello.

**Quién usa qué.** *Grupo beneficiario:* se forma, activa su sello, crea campañas, sube evidencias y arma su perfil. *Reciclando Sonrisas:* marca cursos, aprueba grupos y campañas, revisa evidencias, libera fondos y emite certificados. *Donador:* dona y ve en qué se usó su aporte. *Administrador:* gestiona usuarios y parámetros. *Público:* ve campañas, perfiles, transparencia y verifica sellos sin cuenta.

## Cómo llega tu donación

1. Tú, donante verificado, eliges cuánto USDC aportar.
2. Renova prepara la transacción y tú la firmas en tu wallet. Renova nunca ve tu clave. Si entraste con Google o correo, la wallet la crea Pollar, que guarda su clave y puede firmar con ella en tu nombre.
3. El dinero queda en un contrato de garantía (escrow) de esa campaña en Stellar. No pasa al grupo de una vez: se libera por partes y solo la fundación puede liberarlo.
4. El grupo sube la evidencia de un hito y firma que está completado; la fundación la revisa, la aprueba y libera solo esa parte (menos una pequeña comisión del servicio de escrow).

Los montos en pesos (COP) son una referencia calculada con la tasa congelada de la campaña; las donaciones se hacen en USDC de testnet.

## Lo que nos diferencia

- **Dinero retenido, no prometido.** Los aportes viven en un escrow multi-release de Trustless Work: un release por hito, y ninguno sale sin evidencia aprobada.
- **Sello Renova verificable en la cadena.** `/verificar` consulta la red Stellar, no nuestra base de datos. Si RS lo revoca, deja de valer.
- **Privacidad por diseño.** En la cadena solo hay wallets, montos, hashes y el sello. Hay una revisión de privacidad documentada y una prueba automática que la repite (`npm run test:privacidad`).
- **Sin contraseñas ni claves en el servidor.** El acceso se hace firmando un desafío con la wallet; la plataforma nunca ve claves privadas. Opcionalmente (solo testnet, `POLLAR_PUBLISHABLE_KEY`), los donantes pueden entrar con Google o correo: Pollar recibe el correo, crea la wallet, custodia su clave y puede firmar con ella en nombre del donante.
- **Transparencia pública por campaña:** recibido, liberado y pendiente, con enlace a cada transacción en el explorador.
- **Auditar en la red:** un botón en la transparencia de cada campaña lee Stellar testnet en vivo y compara cada aporte, cada liberación y el saldo del escrow con lo que muestra la plataforma (`npm run test:auditoria`).
- **Certificados de donación en PDF** con el hash de la transacción.
- **Donaciones en especie con custodia** y un ancla on-chain opcional que no contiene datos personales.
- **Necesidades en especie por campaña:** el grupo declara qué espera recibir en especie (cantidad y valor unitario); cada donación en especie responde a una necesidad y, cuando RS la valida, se descuenta de lo que falta. La meta total suma dinero y especie; el escrow solo maneja el dinero.
- **Fondo de RS:** antes de aportar, el donador acepta que lo no liberado no se le devuelve. La fundación puede cancelar, con un motivo, una campaña publicada o en ejecución; el saldo no liberado se traslada al Fondo de RS con firmas en el escrow (normalmente la del grupo y la de la fundación). Si el grupo no firma, el dinero queda retenido. El tratamiento legal está por confirmar con la fundación.
- **Tasa COP/USDC congelada** al aprobar la campaña, para que las metas en pesos y los aportes en USDC no se muevan en medio del proceso.
- **Perfiles públicos con imágenes**, para que los grupos tengan alcance y los donadores conozcan a quién apoyan.
- **Demo reproducible:** datos de demo simulados y claramente marcados (`SIMULADO-`) para ver el sistema "andando" sin esperar a la testnet.

## Flujo de la aplicación

```mermaid
flowchart TD
  subgraph A["1. Acceso"]
    A1["Conecta wallet<br/>Freighter, xBull, etc."] --> A2["Firma desafío<br/>sin entregar claves"] --> A3["Sesión y rol<br/>Admin, RS, grupo, donador"]
  end
  subgraph B["2. Habilitación del grupo"]
    B1["RS marca cursos<br/>checklist del grupo"] --> B2["Grupo activa sello<br/>crea la trustline"] --> B3["RS aprueba y emite<br/>1 RENOVA al grupo"]
  end
  subgraph C["3. Campaña"]
    C1["Grupo crea y envía<br/>meta, hitos, entregables"] --> C2["RS revisa<br/>aprueba, devuelve, rechaza"] --> C3["Escrow y publicación<br/>Trustless Work"]
    C2 -. devuelve con observaciones .-> C1
  end
  subgraph D["4. Donación por hitos"]
    D1["Donador aporta<br/>USDC testnet al escrow"] --> D2["Grupo sube evidencia<br/>hash SHA-256"] --> D3["RS aprueba y libera<br/>un release por hito"]
  end
  subgraph E["5. Transparencia"]
    E1["Verificar sello<br/>pública, sin cuenta"]
    E2["Campaña pública<br/>recibido y liberado"]
    E3["Certificado de donación<br/>emitido por RS"]
  end
  A --> B --> C --> D --> E
  classDef hecho fill:#E1F5EE,stroke:#0F6E56,color:#085041
  classDef pendiente fill:#EFEFEF,stroke:#5E5E5E,color:#2C2C2C,stroke-dasharray:4 3
  class A1,A2,A3,B1,B2,B3,C1,C2,C3,D1,D2,D3,E1,E2,E3 hecho
```

Leyenda: verde = implementado en main (estado al 2026-12-20). El flujo completo se probó en testnet: aprobar la campaña crea el escrow, que solo se puede crear si la wallet del grupo tiene la trustline de USDC.

El Sello Renova es el activo RENOVA en Stellar testnet. La verificación pública en `/verificar` consulta la red Stellar, no la base de datos.

## Cómo lo desarrollamos

- **Primero el SRS.** Escribimos la [especificación de requisitos](docs/SRS.md) con requisitos numerados (RF y RNF), casos de uso y decisiones por confirmar con la fundación.
- **Un issue por requisito, un PR por cambio.** Nada se sube directo a `main`: cada cambio va en una rama con su pull request y se revisa antes de mezclarse.
- **Pruebas automáticas** (`npm test` las ejecuta todas; `npm run test:<área>`, una): reglas de negocio, autenticación, seguridad, escrow, evidencias, liberación, privacidad y más. Corren sobre una base PostgreSQL en memoria (PGlite) y no tocan la testnet, salvo `test:stellar`, `test:habilitacion:stellar` y `test:ancla:testnet`, que `npm test` omite.
- **Privacidad revisada y repetible.** La revisión de lo que se escribe en la cadena está documentada y se puede volver a ejecutar.
- **Probado de punta a punta en testnet:** aprobar una campaña crea el escrow, se dona, se sube evidencia y se libera por hito.
- **Apoyo de IA.** Parte del código se escribió con asistencia de Claude Code; los commits lo indican.

## Tecnologías

| Capa | Herramientas |
|---|---|
| Aplicación | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 |
| Datos | PostgreSQL (`pg`), migraciones SQL propias y almacenamiento compatible con S3 para las evidencias (MinIO en local) |
| Blockchain | Stellar testnet, `@stellar/stellar-sdk`, [Trustless Work](https://docs.trustlesswork.com) (escrow multi-release) |
| Wallets | Stellar Wallets Kit: Freighter, xBull, Albedo, LOBSTR y otras. Opcional para donantes: Pollar (Google o correo; Pollar custodia la clave y puede firmar en nombre del donante) |
| Autenticación | Desafío firmado con la wallet y sesión con JWT (`jose`) |
| Pruebas | Scripts en Node con PGlite (PostgreSQL en memoria) |
| Despliegue | Local con Docker Compose; preparado para Railway (servicio web, PostgreSQL y Bucket) |

## Documentación

- [Especificación de requisitos (SRS)](docs/SRS.md)

## Estado

Hackathon del 19-20 de diciembre de 2026. Todo corre en testnet. Implementado: fortalecimiento y Sello Renova, campañas con escrow por hitos, donaciones en USDC, evidencias y liberación, transparencia pública, certificados, perfiles públicos con imágenes y donaciones en especie con ancla opcional.

Probado a mano el 31-dic-2026 en testnet (entorno local): cancelación con traslado al Fondo de RS y ancla de donaciones en especie. Pendiente: la firma de la revisión de privacidad y la confirmación legal del Fondo de RS. Opcional: revisión de evidencia con IA (#30).

## Despliegue

Hoy Renova funciona solo en local; la demo pública ya no está activa. El proyecto está preparado para desplegarse, por ejemplo en Railway (servicio web, PostgreSQL y Bucket), con las variables de `.env.example`; las migraciones se aplican al arrancar y la salud se consulta en `/api/health`. La versión actual no se ha probado desplegada.

**Si se despliega: TLS con la base de datos.** Con un host privado (`*.railway.internal`, local o un nombre sin punto, como `db` en Docker) no hay que hacer nada. Con un host público la conexión es TLS y se verifica el certificado. El Postgres de Railway usa su propia CA, así que su URL pública necesita `DATABASE_CA_CERT` con el contenido de `/var/lib/postgresql/data/certs/root.crt`; antes de usarlo, comprueba que su huella SHA-256 coincide con la que aparece en el log de arranque de la base.

El límite de intentos por IP identifica al visitante con `X-Real-IP` solo en Railway; en cualquier otro entorno todos los visitantes comparten un contador por ruta. Si se despliega en Railway, comprueba que Railway sobrescribe un `X-Real-IP` enviado por el cliente.

### Wallets y roles

- `SEED_ADMIN_WALLET`: wallet del administrador (también actúa como RS si coincide con `SEED_RS_WALLET`). Al cambiarla, el seed crea el nuevo admin; el anterior sigue existiendo en la base.
- `SEED_RS_WALLET` (o `RENOVA_ISSUER`): wallet de Reciclando Sonrisas y emisora del Sello Renova. Debe tener la clave disponible para firmar. Si la cambias, los sellos ya emitidos siguen verificándose contra el emisor con que se emitieron; desde `/rs/habilitacion` se pueden reemitir con el emisor nuevo o, si el anterior ya no está disponible, revocar solo en Renova.
- **Trustline de USDC:** la wallet del grupo (receptor del escrow) y las de los donadores necesitan XLM de prueba y la trustline de USDC (emisor `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`). Sin ella, aprobar una campaña falla con "No se pudo completar la operación con Trustless Work" (el detalle, "receiver sin el activo USDC", solo queda en el log del servidor).
- Un donador debe estar verificado por RS o el admin para aportar.
- Guarda la frase de recuperación de cada wallet: sin ella no se recupera la cuenta.

## Desarrollo local

```bash
npm install
cp .env.example .env   # completar valores
npm run dev
```

`npm test` ejecuta todas las pruebas salvo las de testnet.

Con Docker: copia `.env.example` como `.env`, completa los valores y ejecuta `docker compose up -d --build`. La app queda en `http://localhost:3001`, con PostgreSQL y MinIO incluidos.

Pruebas: `npm run test:<área>` (por ejemplo `test:campanas`, `test:imagenes`, `test:privacidad`). Usan una base en memoria y no tocan testnet, salvo `test:ancla:testnet`.

## Datos de demo

Datos de prueba opcionales para recorrer el flujo completo en testnet. Son idempotentes: volver a cargarlos no duplica filas ni reinicia estados avanzados.

**Cómo cargarlos.** Define `SEED_DEMO=true` en `.env` y elige una opción:

```bash
npm run db:seed   # solo carga la seed
npm start         # ejecuta la seed antes de arrancar; si falla, el servidor arranca igual
```

**Wallets.** Usa wallets públicas de testnet (nunca claves secretas): `SEED_GRUPO_WALLET`, `SEED_GRUPO2_WALLET`, `SEED_DONADOR_WALLET` y `SEED_DONADOR2_WALLET`. Requiere `SEED_RS_WALLET`; sin ella no se carga nada de la demo. Cada wallet que firme transacciones necesita XLM de prueba y trustline de USDC.

**Qué se siembra.**

| Registro | Estado inicial |
|---|---|
| Colectivo demo Atlántico (`SEED_GRUPO_WALLET`) | En formación, 2 de 3 cursos completados |
| Ritmo y Reciclaje (`SEED_GRUPO2_WALLET`) | Habilitado, con la campaña siguiente |
| "Tambores y equipo de sonido para Ritmo y Reciclaje" | En revisión, meta y presupuesto 1.000.000 COP, hitos de 500.000 / 250.000 / 250.000 |
| Donante Externo Verificado (`SEED_DONADOR_WALLET`) | Verificado |
| Donante Pendiente de Verificación (`SEED_DONADOR2_WALLET`) | Pendiente |

**Portadas de las campañas de demo.** Al arrancar con `SEED_DEMO=true`, las campañas de demo que no tengan portada reciben una foto de `scripts/demo-imagenes/` (se guarda en la tabla `imagen`; si el grupo sube la suya, no se toca). Son fotos libres de Unsplash, sin personas, y no son de los grupos reales:
[huerta](https://unsplash.com/es/fotos/un-par-de-cajas-de-madera-llenas-de-tierra-GXEPGA3k7N0), [biblioteca](https://unsplash.com/es/fotos/estanteria-de-madera-marron-con-libros-fhOQfT1eVEA), [balones](https://unsplash.com/es/fotos/balon-de-futbol-blanco-y-negro-en-campo-de-cesped-dKCKiC0BQtU), [tambores](https://unsplash.com/es/fotos/fotografia-de-enfoque-selectivo-del-instrumento-djembe-marron-ekBOf6sJYYo), [textil](https://unsplash.com/es/fotos/una-mesa-cubierta-con-un-monton-de-carretes-de-hilo-de-diferentes-colores-xssNT5VjsyM) y [lutería](https://unsplash.com/es/fotos/lote-de-herramientas-manuales-surtidas-en-estante-de-madera-marron-4dVDBMAho8c) (licencia de Unsplash).

**Qué no se siembra.** Aportes, escrows, hashes de transacción, evidencias y certificados. Salen del flujo real en testnet.

**Orden sugerido de demo.**

1. RS verifica al donador pendiente.
2. RS aprueba la campaña de Ritmo y Reciclaje; se crea el escrow en Trustless Work.
3. RS publica la campaña.
4. El donador aporta USDC de prueba al escrow.
5. El grupo sube evidencia de un hito.
6. RS aprueba la evidencia y libera el hito.
7. Transparencia pública: campaña con lo recibido y lo liberado.
8. Habilitación en vivo del primer grupo (Colectivo demo Atlántico): RS marca cursos, el grupo activa el sello y RS lo aprueba. Luego verifica en `/verificar`.

> **Nota:** el sello de Ritmo y Reciclaje es solo una precondición en la base de datos, sin hash de transacción. `/verificar` consulta la cadena real, así que el sello on-chain se demuestra con la habilitación en vivo del primer grupo.

### Datos simulados (campañas ya avanzadas)

Para ver la plataforma "andando" sin esperar el flujo en testnet (pruebas internas y demo), define además `SEED_DEMO_SIMULADO=true` (junto con `SEED_DEMO=true`). Es idempotente y no toca la campaña de la demo en vivo.

| Qué se crea | Detalle |
|---|---|
| Grupo "Semillas del Caribe (simulado)" | Habilitado, 3/3 cursos, sello vigente sin hash, portafolio |
| 3 donadores simulados | Verificados; fundación, empresa y persona (uno aporta como anónimo) |
| Huerta comunitaria y compostaje en Soledad | En ejecución: 1 hito liberado, 1 con evidencia por revisar, 1 pendiente; 3 donaciones en especie (registrada, en tránsito, entregada) |
| Biblioteca móvil de reciclaje | Completada: todos los hitos liberados, atribuciones y certificados |
| Uniformes y balones para la escuela de fútbol | Publicada, financiada parcialmente (incluye un aporte del `SEED_DONADOR_WALLET` si existe) |
| Taller de lutería con residuos | Enviada, lista para que RS la revise |
| Reciclaje textil para mujeres cabeza de hogar | Rechazada, con comentario de RS |

**Qué es falso.** Nada de esto existe en la cadena: todo hash o id on-chain empieza por `SIMULADO-` y las wallets son marcadores sin clave (nadie inicia sesión con ellas). Los enlaces a Stellar Expert y las descargas de evidencia de estos registros no abren nada, y no se puede donar ni liberar contra sus escrows. Para mostrar la cadena real usa la campaña en vivo (Ritmo y Reciclaje).

Prueba: `npm run test:demo-simulado`.

## Revisión de privacidad on-chain (RNF-01, RNF-02, RNF-04)

Revisión del 19-dic-2026, actualizada el 20-dic-2026 (perfiles públicos e imágenes, filas 7 y 11), sobre todo lo que la plataforma escribe en Stellar testnet y en Trustless Work. Se repite con `npm run test:privacidad` (11 comprobaciones automáticas). Actualizada el 19-dic-2026 para incluir el ancla on-chain de las donaciones en especie (fila 10).

| # | Verificación | Resultado |
|---|---|---|
| 1 | Qué se escribe on-chain: wallets, montos en USDC, hashes SHA-256, el Sello Renova (activo `RENOVA`) e identificadores de campaña, escrow y transacción | Cumple |
| 2 | Creación del escrow: título y descripción son etiquetas neutras (`Renova · campaña <id>`) y los hitos se llaman `Hito N`. El texto libre del grupo (título, descripción, hitos) **no** se envía a la cadena | Cumple (corregido en esta revisión: antes se enviaban esos textos) |
| 3 | Evidencia del hito: a la cadena solo va `sha256:<hash>`; la descripción escrita por el grupo y el archivo se quedan en la base de datos y el bucket | Cumple (corregido: antes se enviaba también la descripción) |
| 4 | Memos: ninguna transacción Stellar escribe memos | Cumple |
| 5 | Operaciones Stellar usadas: `setOptions`, `changeTrust`, `setTrustLineFlags`, `payment`, `clawback` (sello) y `manageData` (desafío de login, que se firma pero nunca se envía a la red, y ancla de donaciones en especie, fila 10) | Cumple |
| 6 | Nombre del activo del sello: `RENOVA` (sin datos de beneficiarios ni de menores) | Cumple |
| 7 | Datos de donadores y beneficiarios: nombres, contactos y responsables viven solo en PostgreSQL y las páginas públicas no los muestran. Excepción: si un donante entra con Google o correo, Pollar (un tercero) recibe su correo y los datos básicos de su cuenta. El perfil público del grupo solo muestra lo que el propio grupo publica (nombre de la organización, foto, motivo y actividades) | Cumple (`test:perfil` verifica que no salen contacto ni responsable) |
| 8 | Evidencias con menores: se publican solo evidencias aprobadas por RS y con la confirmación de privacidad; `archivo_key` nunca se expone | Cumple (el control de rostros lo hace la revisión de RS) |
| 9 | Secretos: sin `.env` versionados, `.env.example` sin valores, sin semillas secretas Stellar ni llaves de API en los archivos versionados; la plataforma nunca guarda claves privadas (firma en la wallet del usuario o, si entró con Google o correo, en Pollar, que custodia esa clave y puede firmar con ella) | Cumple |
| 10 | Ancla de donaciones en especie (RF-55): una operación `manageData` firmada por RS con nombre `renova:esp:<id corto>:<val\|ent>:<AAAAMMDDThhmmZ>:<código DANE>` y como valor un hash SHA-256 de 32 bytes. El servidor rechaza cualquier otro nombre, valor, memo u operación. El hash resume solo datos públicos de la donación (sin donador, detalle del lugar, notas ni archivos). No mueve dinero | Cumple (cubierto por `test:ancla`, `test:especie` y `test:privacidad`; probado a mano con la wallet de RS el 31-dic-2026) |
| 11 | Imágenes de perfil y portadas (#73): se guardan en PostgreSQL, nunca en la cadena ni en el bucket de evidencias. Solo JPG, PNG o WebP detectados por sus bytes, máx. 1,5 MB. Quien sube confirma que tiene autorización para publicarlas; se sirven solo si son la foto de un grupo activo o la portada de una campaña visible | Cumple (`test:imagenes`). No hay revisión previa de RS ni botón para retirar una imagen: ver limitación (e) |

**Imágenes (#73).** Las fotos de perfil y portadas de campaña las sube el grupo, se reducen en el navegador (máx. 1,5 MB, JPG/PNG/WebP) y se guardan en PostgreSQL, nunca en la cadena. Quien sube confirma que tiene autorización para publicarlas (puede haber menores). Se publican sin revisión previa de RS por decisión del equipo; solo se sirven si son la foto de un grupo activo o la portada de una campaña visible.

**Limitaciones conocidas.** (a) El título, la descripción y los hitos de la campaña ya no se ven en el panel de Trustless Work; se ven en la página pública de transparencia de Renova. (b) La revisión de secretos cubre los archivos versionados actuales, no es una auditoría de todo el historial de git. (c) Las direcciones de wallet son públicas por diseño; quien conozca una wallet puede ver sus movimientos en el explorador. (d) Donaciones en especie: la tabla `ancla_especie` (migración 004) solo guarda `etiqueta` y `hash_registro`, y solo se escribe cuando RS firma el ancla desde su wallet (rutas `ancla/preparar` y `ancla/confirmar`). El 31-dic-2026 se firmaron las dos anclas en testnet con la wallet de RS: cada transacción lleva la etiqueta (id corto de la donación, paso, fecha y código de municipio) y el hash, sin descripción del bien, zona ni nombres. (e) Imágenes: se publican sin revisión previa de RS por decisión del equipo, y el administrador todavía no puede retirarlas desde la interfaz; si hiciera falta, se borran en la base de datos. Las fotos pueden mostrar menores: la confirmación de autorización del grupo es el único control antes de publicar.

**Revisión firmada por:** ______________________  **Fecha:** ____________
