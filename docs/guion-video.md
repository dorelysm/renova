# Guion del video de demostración (#25)

**Duración objetivo:** 4:30 a 5:15 minutos. **Idioma:** español. **Formato:** grabación de pantalla con voz en off, un solo recorrido sin cortes largos.
**Mensaje central:** *cada peso donado se puede seguir hasta lo que financió, y nadie puede mover el dinero sin evidencia aprobada.*

> Estado: borrador. El flujo completo en testnet (aporte, evidencia, liberación) debe ensayarse de punta a punta antes de grabar; este guion asume que funciona. Si algún paso falla en el ensayo, se graba el resto y se explica la limitación en voz en off, sin ocultarla.

## Antes de grabar (checklist)

- [ ] Base con datos de demo cargados (`SEED_DEMO=true`, ver README "Datos de demo") y las tres wallets de demo con XLM de prueba y trustline USDC.
- [ ] La wallet del donador verificado tiene USDC de prueba (faucet de Circle, red Stellar) para aportar ≥ 25 USDC.
- [ ] Sesiones listas en pestañas separadas: administrador (opera todas las pantallas de RS), grupo (Por los mangles), donador, y la vista pública sin sesión. Una sola persona puede grabar todo; no hace falta que otra persona firme por RS.
- [ ] Una campaña publicada **con necesidades en especie** (por ejemplo 12 palas a 30.000 COP y 30 meriendas): las campañas anteriores no las tienen. Se crea o se edita en borrador, RS la aprueba y la publica.
- [ ] Para la escena de transparencia, abrir la campaña con escrow real (`e3ff7e43-2d29-4dea-8a5c-e199c43340f4`) y probar antes el botón "Auditar en la red". Si se hizo una liberación real, comprobar que la fila de liberación también diga "coincide".
- [ ] Un archivo de evidencia de ejemplo (foto sin rostros ni datos personales).
- [ ] Ensayar el hito completo con dos wallets (grupo y RS), en este orden: evidencia → el grupo firma «completado» → RS aprueba → RS libera. Si RS aprueba antes de que el grupo firme, el grupo aún puede firmar (#105), pero los fondos no se liberan hasta esa firma. Anotar cualquier fallo como issue (#108).
- [ ] Explorador de testnet abierto en otra pestaña, listo para abrir cada transacción justo después de firmarla (ver "Mostrar la prueba en la cadena en cada paso").
- [ ] Ensayo completo con cronómetro; borrar datos de ensayo antes de la toma final.
- [ ] Sin claves, semillas ni `.env` visibles en pantalla.

## Guion por escenas

| Tiempo | Pantalla | Voz en off |
|---|---|---|
| **0:00–0:30** Problema | Portada de Renova | "¿Alguna vez donaste a una organización pequeña y te quedaste preguntando si el dinero llegó y en qué se usó? Hoy casi nadie puede responderlo, ni quien dona ni quien recibe. Vamos a seguir un millón de pesos, de la donación a los mangles que se siembran en la playa. Esto es Renova: cada aporte queda atado a hitos y a evidencia." |
| **0:30–1:00** Solución | Diagrama del README ("Flujo de la aplicación") | "Reciclando Sonrisas fortalece a grupos locales. Quien completa la formación recibe el Sello Renova en Stellar. Sus campañas se financian con USDC retenido en un escrow de Trustless Work, y solo se libera cuando RS aprueba la evidencia de cada hito." |
| **1:00–1:50** Habilitación y Sello | Grupo: `/grupo/sello` → sello activo. Público: `/verificar` con la wallet de "Por los mangles" → vigente, con enlace al explorador | "Por los mangles completó su formación y recibió el Sello Renova, un activo en Stellar emitido por RS. El grupo lo activó firmando con su wallet: la plataforma nunca ve claves privadas. Cualquiera puede verificarlo aquí, sin cuenta: la consulta va directo a la cadena y muestra el sello vigente, con su transacción en el explorador." |
| **1:50–2:30** Campaña y escrow | `/campanas` → "Campaña para plantar mangles" (1.000.000 COP ≈ 250 USDC, 3 hitos). RS: `/rs/campanas` para mostrar la aprobación y el escrow | "Por los mangles propone plantar 50 árboles de mangle en la playa de Puerto Colombia: un millón de pesos en tres hitos, comprar los árboles y dos semanas de campaña con el informe final. Además del dinero, declara lo que espera recibir en especie, por ejemplo doce palas, y la meta total suma ambas cosas. Solo el dinero va al escrow. RS la revisa, la aprueba y se crea el escrow en testnet, con un release por hito. Se publica con la tasa del día congelada." |
| **2:30–3:10** Donación | Donador: `/campanas` → Donar → firma → confirmación. Luego `/donador/certificados` | "Un donador verificado elige cuánto USDC de prueba aportar. Renova prepara la transacción y él la firma en su wallet: Renova nunca ve su clave. Si entra con Google o correo, la clave la guarda Pollar, no Renova, y Pollar puede firmar con ella en su nombre. El dinero queda en el escrow de la campaña y no pasa al grupo de una vez: solo RS puede liberarlo, por partes. El grupo sube la evidencia de un hito y firma que está completado; RS la aprueba y libera esa parte, menos una pequeña comisión del escrow. RS le emite el certificado, que puede descargar en PDF, con el hash de su transacción." |
| **3:10–3:45** Evidencia y liberación | Grupo: «Mis campañas» → campaña en ejecución (avance de hitos) → «Evidencias de los hitos» → sube la evidencia del hito 1 y firma «marcar completado». RS: `/rs/evidencias` (o el panel) → aprueba → libera (dos firmas) | "El grupo compró los árboles de mangle, sube la evidencia del primer hito y firma en su wallet que está completado. RS la revisa buscando que no haya rostros de menores ni datos personales, la aprueba y libera ese hito. Solo ese monto sale del escrow, y el grupo ve su avance en cada paso." |
| **3:45–4:15** Donación en especie | Donador: `/donador/especie/nueva` → elige la necesidad ("Palas, faltan 7") y la cantidad. RS: `/rs/especie` → valida y recibe en custodia. Grupo: `/grupo/especie` → confirma la entrega. Mostrar la página pública de la campaña antes y después: "Palas: 5 de 12 cubiertas" y la meta total que baja. Donador: `/donador/especie` → constancia | "No todo aporte es dinero: también se pueden donar bienes. El donador elige qué necesidad de la campaña cubre, por ejemplo cinco palas. RS las valida y las recibe en custodia, el grupo confirma la entrega, y lo donado se descuenta de lo que falta para la meta. Cada paso queda registrado y el donador recibe su constancia. Mismo principio: se sabe dónde está lo donado y a quién llegó." |
| **4:15–4:40** Transparencia | Vista pública sin sesión: `/campanas/[id]/transparencia` → recibido, liberado, pendiente, hash en el explorador. Botón "Auditar en la red" (comparar con Stellar). Panel `/rs/seguimiento` | "Cualquier persona puede auditar la campaña: lo recibido, lo liberado y lo que falta, con enlace a cada transacción. Y no hay que creerle a la plataforma: con un botón, el navegador pide a la red Stellar los aportes y el saldo del escrow y los compara con lo que muestra la página. Aquí coinciden. RS ve en un solo panel qué está pendiente y los totales por campaña y por donador." |
| **4:40–5:00** Privacidad y cierre | README "Revisión de privacidad on-chain" | "En la cadena solo hay wallets, montos, hashes y el sello. Ningún nombre, contacto ni dato de menores: eso vive en la base de datos y se revisa antes de publicarse. Renova: donaciones protegidas y verificables." |

## Mostrar la prueba en la cadena en cada paso

**Regla de grabación:** después de cada firma, mostrar en el explorador de testnet la transacción que acaba de ocurrir, durante 3 a 5 segundos, antes de pasar a la siguiente escena. Es la forma de que el espectador vea que no es una maqueta.

| Paso | Qué se muestra en el explorador |
|---|---|
| Sello Renova | La cuenta del grupo con 1 `RENOVA` y la transacción de emisión; luego `/verificar` con su enlace al explorador |
| Aprobar campaña | La transacción de creación del escrow (contrato Soroban de la campaña) |
| Donación | La transacción de fondeo y el mismo hash impreso en el certificado PDF |
| Aprobar evidencia | La transacción de aprobación del hito |
| Liberar hito | La transacción de liberación: sale solo el monto de ese hito |
| Donación en especie | La operación `manageData` del ancla, con su etiqueta y el hash. Si aún no se probó con la wallet real de RS (#56), mostrar el formato en pantalla y decirlo |
| Transparencia | Un enlace de la vista pública abriendo su transacción en el explorador, y el resultado de "Auditar en la red" (filas "coincide") |

Si algún paso no aparece en el explorador al instante, esperar a que Horizon lo confirme y no cortar la toma: es parte de la demostración.

## Escena técnica de blockchain (opcional, 45–50 s)

**Dónde va:** entre Transparencia y Cierre. Con ella el video pasa de 5:00 a unos 5:45. Para mantenerlo en 5:00, recortar unos 10 s a Problema, Solución y Donación en especie, o grabarla como versión extendida para los jurados técnicos y dejar la corta como principal.

| Tiempo | Pantalla | Voz en off |
|---|---|---|
| **+0:00–0:15** Qué vive en la cadena | Explorador de testnet con la cuenta de RS (activo `RENOVA`) y el escrow de la campaña | "Todo corre en Stellar testnet. El Sello Renova es un activo clásico, RENOVA, emitido por la wallet de RS. Esa cuenta tiene activadas las banderas de autorización requerida, revocable y clawback: el grupo crea su trustline, RS la autoriza y le paga un RENOVA en una sola transacción. Si el sello se revoca, RS recupera el saldo y desautoriza la trustline." |
| **+0:15–0:35** Escrow y firmas | Una transacción de liberación en el explorador; si hay tiempo, `/campanas/[id]/transparencia` | "El dinero vive en un escrow de Trustless Work, un contrato Soroban de liberación múltiple: un release por hito, con los montos en USDC a siete decimales. La plataforma nunca guarda claves: arma la transacción sin firmar, la firma la wallet del usuario y, antes de enviarla, el servidor revisa quién firma, qué función invoca, el monto y su vigencia. Si el envío falla y se reintenta, no se duplica: se consulta la red por el hash." |
| **+0:35–0:50** Qué se escribe y qué no | Operación `manageData` de un ancla en el explorador (si ya se probó; si no, mostrar el formato en pantalla) | "En la cadena van wallets, montos, el sello y hashes SHA-256: de la evidencia solo viaja su hash, nunca el archivo ni la descripción. Las donaciones en especie se anclan con una operación manageData firmada por RS: una etiqueta con el id corto, el paso (validación o entrega), la fecha y el código DANE del municipio, y como valor un hash de 32 bytes. No mueve dinero, no lleva memo y el servidor rechaza cualquier otra forma. Ningún nombre, contacto ni dato de menores toca la cadena." |

**Puntos de apoyo para quien graba** (verificados en el código y el README):
- Operaciones Stellar usadas: `setOptions`, `changeTrust`, `setTrustLineFlags`, `payment`, `clawback` y `manageData`. Ninguna transacción escribe memos.
- El desafío de login se firma con la wallet pero nunca se envía a la red.
- Formato del ancla: `renova:esp:<id corto>:<val|ent>:<AAAAMMDDThhmmZ>:<código DANE>`. La etiqueta debe ser reciente (30 min) al confirmar, para impedir reutilizar una transacción vieja.
- Revisión de privacidad repetible: `npm run test:privacidad` (11 comprobaciones).

## Lo que se dice con honestidad

- Todo corre en **Stellar testnet** con USDC de prueba; no hay dinero real.
- Las donaciones en especie se muestran en el video (registro, custodia, entrega y constancia); además tienen ancla on-chain, probada con pruebas automáticas pero aún no a mano con la wallet real de RS (#56). Decirlo en voz en off si se muestra el ancla. El CSV, el perfil de impacto y la revisión asistida por IA **no están en esta versión** (son opcionales).
- Del escrow Soroban, al fondear el validador de XDR exige el nombre exacto `fund_escrow` con aportante y monto en su posición, y antes de confirmar se comprueba la transferencia en la red. En completar, aprobar y liberar solo exige que el nombre contenga un fragmento y busca los valores entre los argumentos; no decir en el video que en esos pasos se verifica el nombre exacto.
- Si un paso se grabó con datos precargados (por ejemplo, los 4.000 COP que ya tiene la campaña de mangles vienen de pruebas previas), se dice. El sello de Por los mangles es real: está en la cadena de testnet.
- Las pantallas y firmas de RS se hacen desde la cuenta de administrador, que cubre las funciones de RS. En la voz en off se sigue diciendo "RS", porque es el rol que cumple.
- La campaña de mangles ya está aprobada y publicada. Para grabar la aprobación y la creación del escrow en vivo hay que crear una campaña nueva desde `/grupo/campanas` y que RS la apruebe.

## Tomas de respaldo

Si la red de testnet falla el día de la grabación: grabar las escenas de interfaz y mostrar, para lo on-chain, transacciones ya hechas en el explorador.

## Entrega

- [ ] Subir el video y enlazarlo en el README, junto con el repositorio y la demo desplegada.
- [ ] Fecha límite: pendiente de confirmar (hora y zona horaria); la hora anotada antes no era la correcta.
