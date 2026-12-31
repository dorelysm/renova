# Especificación de Requisitos de Software (SRS): Renova

| Campo | Valor |
|---|---|
| Proyecto | Renova, programa de fortalecimiento y financiamiento de grupos beneficiarios |
| Cliente / fundación | Reciclando Sonrisas (RS), Atlántico, Colombia |
| Reto | Reto Renova · Bloque Solidario (QuillaBlocks), testnet de Stellar |
| Versión | 0.6 (borrador para hackathon) |
| Fecha | 2026-12-31 |
| Fuente adicional | Presentación institucional de Reciclando Sonrisas |
| Estado | Borrador v0.6 (meta definida como personas o unidades). Desde v0.5: diseño de donaciones en especie con custodia y ancla on-chain (propuesto), sobre las decisiones del issue #27 (BAKEKI), las correcciones de revisión y el destino de fondos no liberados (Fondo de RS). Los puntos marcados como **(propuesto)** siguen siendo propuestas del equipo, no requisitos de la fundación. |

---

## 1. Introducción

### 1.1 Propósito

Este documento define los requisitos funcionales y no funcionales de la plataforma Renova. La plataforma acompaña a una organización comunitaria desde su fortalecimiento hasta recibir fondos para una iniciativa concreta, con cada aporte retenido en un escrow y liberado por hitos verificados. Está dirigido al equipo de desarrollo, a los jueces del reto y a RS como validadora del alcance.

### 1.2 Alcance

Renova cubre el recorrido completo:

1. **Fortalecimiento:** checklist de cursos por grupo, marcado por RS.
2. **Habilitación:** aprobación de RS y emisión del Sello Renova.
3. **Campaña:** creación, revisión y aprobación de un proyecto con meta, entregables e hitos.
4. **Donación protegida:** fondeo de un escrow multi-release en USDC testnet, liberación por hito tras aprobación de evidencia y certificados de donación.
5. **Transparencia:** vistas públicas y privadas del uso de cada donación.

Todo el sistema opera sobre **Stellar testnet**. No se contempla mainnet.

### 1.3 Definiciones, siglas y abreviaturas

| Término | Definición |
|---|---|
| RS | Reciclando Sonrisas, fundación que opera Renova. |
| Grupo beneficiario | Organización comunitaria de base (grupo de barrio, colectivo ambiental, iniciativa de ecoturismo o artesanías) que recibe acompañamiento y fondos. |
| Administrador de sistema | Usuario con acceso total a la plataforma. |
| Donador | Persona o entidad que aporta fondos a una campaña. Puede ser RS (donación propia) o externo. |
| Curso (de fortalecimiento) | Módulo del checklist: marketing digital, formulación de proyectos o contabilidad. La lista es configurable. |
| Sello Renova | Habilitación del grupo, representada como activo Stellar RENOVA (ver RF-10). |
| Campaña | Proyecto del grupo con meta, presupuesto, entregables e hitos, sujeto a aprobación de RS. |
| Meta | Número de personas o unidades que la campaña busca beneficiar. No es un monto de dinero. |
| Monto a recaudar | Dinero que la campaña busca recaudar: la suma de sus hitos (igual al presupuesto, RF-20). Se expresa en COP y su equivalencia operativa en USDC se calcula con la tasa COP/USD congelada al aprobar la campaña. En este documento, «alcanzar la meta» (de financiación) se refiere a este monto. |
| Presupuesto mínimo | Monto mínimo que una campaña debe declarar: $200.000 COP para el MVP, configurable por el administrador. |
| Entregable | Resultado tangible que el grupo se compromete a producir con los fondos. |
| Hito | Tramo de pago de la campaña, con monto y entregable asociado. Corresponde a un release del escrow. |
| Evidencia | Foto o documento que el grupo sube para demostrar un hito. |
| Escrow | Cuenta/contrato que retiene los fondos hasta la liberación de cada hito. |
| Escrow multi-release | Escrow con varios hitos liberables de forma independiente. Implementado con Trustless Work. |
| Fondo de RS | Fondo de Reciclando Sonrisas al que pasan los fondos no liberados de una campaña cancelada o que vence sin alcanzar la meta. Se usa para financiar otras campañas (RF-49, RF-50). |
| Donación en especie | Aporte de bienes o servicios (no de dinero) a una campaña, con descripción y valor estimado. No mueve fondos ni libera hitos (RF-27, sección 3.10; propuesto). |
| Custodia | Seguimiento de dónde está físicamente un bien donado y de quién lo tiene, mediante movimientos registrados con estado, zona general, fecha y hora. Es declarativa y con evidencia; no hay rastreo automático (RF-53; propuesto). |
| Ancla on-chain | Transacción de Stellar firmada por RS que escribe en la cadena solo una etiqueta (paso, fecha y hora UTC, código de municipio) y el hash SHA-256 del registro de la donación en especie. No transfiere valor y no contiene datos personales (RF-55; propuesto). |
| Trustless Work | Infraestructura de escrows sobre Stellar usada por el proyecto (ver referencias). |
| USDC testnet | Stablecoin de prueba usada para fondear los escrows. |
| Wallet | Billetera Stellar del usuario (Varial, antes Freighter, o compatible con Stellar Wallets Kit). |
| Trustline | Relación que una cuenta Stellar necesita para mantener un activo emitido por otra cuenta. |
| AUTH_REQUIRED / CLAWBACK | Banderas de la cuenta emisora de Stellar. Permiten autorizar trustlines y revocar activos. |
| Hash SHA-256 | Huella digital de un archivo de evidencia, usada para verificar que no fue alterado. |
| PII | Información personal identificable (nombres, documentos de identidad, teléfonos, rostros identificables, etc.). |
| Testnet | Red de pruebas de Stellar. Los fondos no tienen valor real. |
| Línea temática | Área en la que se agrupa un grupo o una campaña: conservación, economía circular, turismo sostenible o desarrollo territorial (propuesto). |
| ODS | Objetivos de Desarrollo Sostenible. La fundación contribuye a los ODS 4, 11, 12, 13 y 17 (propuesto). |
| Portafolio del grupo | Perfil del grupo con descripción, línea temática, logo, fotos sin PII e historia de impacto (propuesto; RF-43). |

### 1.4 Referencias

- Reto Renova · Bloque Solidario (`Reto Renova - Bloque Solidario.pdf`, en la carpeta del proyecto).
- Presentación institucional de Reciclando Sonrisas (provista por la fundación).
- Documentación de Stellar: developers.stellar.org.
- Documentación de Trustless Work: docs.trustlesswork.com.
- Stellar Laboratory (cuentas y transacciones de prueba): lab.stellar.org.
- Wallet Varial (antes Freighter): varialwallet.com.
- IEEE Std 830-1998, Recommended Practice for Software Requirements Specifications (estructura de referencia).

---

## 2. Descripción general

### 2.1 Perspectiva del producto

Renova es una aplicación web que combina una base de datos off-chain (PostgreSQL en Railway) con operaciones on-chain en Stellar testnet. La base de datos guarda la información operativa y personal. La cadena guarda solo lo necesario para verificar: direcciones de wallet, montos, hashes de evidencia, el Sello Renova y el estado de los escrows.

Stack propuesto (propuesto): Next.js, TypeScript, Tailwind CSS desplegados en Railway; PostgreSQL de Railway y Railway Bucket (almacenamiento compatible con S3) para la evidencia; Stellar Wallets Kit para Freighter/Varial.

### 2.2 Usuarios y roles

| Rol | Descripción | Cuenta |
|---|---|---|
| Administrador de sistema | Puede hacer todas las acciones, incluida la gestión de usuarios, roles y parámetros. | Precreada |
| Reciclando Sonrisas (RS) | Gestiona donaciones, marca cursos, aprueba grupos y campañas, verifica hitos, emite certificados, verifica donantes externos y revisa la transparencia de todas las donaciones. | Precreada |
| Grupo beneficiario | Ve su progreso en los cursos, recibe el Sello Renova, crea campañas, sube evidencias y recibe donaciones. | Registro con wallet (propuesto) |
| Donador | Externo o RS. Ve campañas publicadas, dona y ve el uso de sus aportes. | Registro con wallet (propuesto); externos requieren verificación previa por RS |
| Público (sin sesión) | Ve las páginas públicas de campañas y el sello verificable. | No aplica |

### 2.3 Restricciones

- **Privacidad:** ningún dato personal de donantes, beneficiarios ni menores de edad se escribe en la blockchain.
- **Red:** todo opera en Stellar testnet con USDC testnet.
- **Tiempo:** desarrollo en 2 días de hackathon. Entrega final: domingo 20 de diciembre de 2026, 11:59 p. m. (repositorio y video demo).
- **Equipo:** de 1 a 4 personas.
- **Verificación de donantes (AML):** la hace la fundación como paso previo. La plataforma solo registra el estado de verificación (propuesto).
- **Stack:** definido en 2.1 (propuesto).

### 2.4 Supuestos y dependencias

- RS puede crear y gestionar sus cuentas de administración antes del uso de la plataforma (propuesto: sin autoregistro para RS).
- Los grupos y donantes tienen una wallet Stellar en testnet y pueden fondearla con USDC testnet mediante un laboratorio o faucet de testnet.
- Trustless Work está disponible para la red de testnet y permite crear un escrow multi-release con roles de aprobador, receptor y resolutor de disputas.
- Los cursos son checklists. No hay contenido educativo dentro de la plataforma.
- Las evidencias fotográficas se gestionan con la política de privacidad de la sección RNF-02.

### 2.5 Alineación con la presentación de la fundación (propuesto)

La presentación institucional de RS describe la "Plataforma Digital RENOVA" con tres módulos y una teoría de cambio. La tabla relaciona cada elemento con los requisitos de este SRS.

| Elemento de la presentación | Requisitos del SRS | Cobertura |
|---|---|---|
| Módulo 1: Repositorio de portafolio e identidad | RF-43, RF-44 | Nuevo: perfil de portafolio del grupo y descarga en PDF. |
| Módulo 2: Banco de proyectos estructurados | RF-45, RF-46; RF-18 a RF-26 | RF-18 a RF-26 ya cubren campañas, validaciones y aprobación. RF-45 y RF-46 son nuevos. |
| Módulo 3: Tablero financiero | RF-37 a RF-39; RF-47 | Los fondos por campaña ya están en RF-37 a RF-39. RF-47 agrega una vista simple para el grupo. |
| Teoría de cambio: diagnóstico, formación práctica, herramientas MVP, articulación y sostenibilidad | RF-07 a RF-10; RF-48 | RF-07 a RF-10 cubren la formación (checklist de cursos). RF-48 agrega el diagnóstico inicial. |

La presentación no menciona Stellar ni escrows. Este SRS mantiene a RS como aprobador de habilitaciones, campañas y hitos, porque el reto exige que la fundación demuestre que cada peso se ejecutó.

---

## 3. Requisitos funcionales

Prioridad: **Must** (imprescindible para la demo), **Should** (importante, si hay tiempo), **Could** (opcional).

### 3.1 Acceso y administración

| ID | Requisito | Prioridad | Criterios de aceptación |
|---|---|---|---|
| RF-01 | El administrador crea, desactiva y asigna roles a usuarios. | Must | Un usuario con rol Admin cambia el rol de una cuenta; el cambio se refleja en el siguiente inicio de sesión y el acceso a rutas se ajusta. |
| RF-02 | Las cuentas de RS y administrador se precrean (seed o panel de Admin). | Must | Sin autoregistro para esos roles: un intento de registro con rol RS o Admin es rechazado. |
| RF-03 | Inicio de sesión con wallet Stellar (propuesto). | Must | El usuario conecta Freighter o Varial, firma un mensaje de desafío y accede. Una sesión sin firma válida no accede a rutas privadas. |
| RF-04 | Registro de grupo beneficiario y de donador externo con wallet. | Must | Tras el primer inicio de sesión, el usuario completa un perfil mínimo (nombre de organización o persona, contacto). El perfil se guarda solo en PostgreSQL. El perfil de portafolio de RF-43 amplía este perfil mínimo (propuesto). |
| RF-05 | RS verifica a un donador externo antes de que pueda donar (propuesto). | Must | Un donador en estado "pendiente" no puede aportar; RS lo cambia a "verificado" y el sistema permite aportar. Queda registrado quién y cuándo verificó. |
| RF-06 | El administrador configura parámetros: lista de cursos, presupuesto mínimo y moneda de referencia. | Must | Cambiar la lista de cursos actualiza el checklist de los grupos sin modificar código. El presupuesto mínimo inicial del MVP es $200.000 COP y puede modificarse desde la configuración. |

### 3.2 Fortalecimiento

| ID | Requisito | Prioridad | Criterios de aceptación |
|---|---|---|---|
| RF-07 | El sistema muestra el catálogo de cursos (marketing digital, formulación de proyectos, contabilidad, u otros configurados). | Must | Cada curso aparece con nombre y estado "pendiente" o "completado" por grupo. |
| RF-08 | RS marca un curso como completado para un grupo, con fecha y responsable. | Must | Al marcar, el curso cambia a "completado" en la vista de RS y del grupo; queda registrado el usuario de RS que lo hizo. |
| RF-09 | RS puede desmarcar un curso marcado por error. | Should | El cambio queda en el historial. El progreso del grupo se recalcula. |
| RF-10 | El grupo ve su progreso (por ejemplo, "2 de 3 cursos completados"). | Must | El progreso del grupo coincide con el número de cursos completados en la base de datos. |

### 3.3 Habilitación y Sello Renova

| ID | Requisito | Prioridad | Criterios de aceptación |
|---|---|---|---|
| RF-11 | Cuando todos los cursos están completados, el sistema marca al grupo como "listo para habilitación" y avisa a RS. | Must | El estado aparece solo si el 100 % de los cursos activos está completado. |
| RF-12 | RS aprueba la habilitación del grupo. | Must | Sin la aprobación de RS, el sello no se emite aunque el progreso sea 100 %. |
| RF-13 | Al aprobar, el sistema emite el Sello Renova como activo Stellar RENOVA (propuesto), emitido por la cuenta de RS hacia la wallet del grupo, con banderas AUTH_REQUIRED y CLAWBACK (propuesto). | Must | En testnet, la wallet del grupo tiene saldo 1 de RENOVA con emisor la cuenta de RS. El hash de la transacción queda guardado y es visible en la plataforma. Requiere que el grupo tenga la trustline creada y que RS la autorice (ver preguntas abiertas). |
| RF-14 | El grupo puede ver y descargar su certificado del Sello Renova. | Must | El certificado muestra nombre del grupo, fecha de emisión, emisor, código del activo y hash de la transacción. Se puede descargar en PDF (propuesto). |
| RF-15 | Cualquier persona puede verificar el Sello Renova de un grupo. | Must | A partir del código del grupo o la dirección de la wallet, la página pública muestra si el grupo tiene RENOVA con emisor RS, con enlace a la transacción en testnet. |
| RF-16 | RS puede revocar el Sello Renova usando CLAWBACK (propuesto). | Should | Tras la revocación, el saldo del grupo es 0, el grupo no puede crear campañas y la página pública muestra "revocado" con fecha. |

### 3.4 Campaña

| ID | Requisito | Prioridad | Criterios de aceptación |
|---|---|---|---|
| RF-17 | Solo un grupo con Sello Renova vigente puede crear campañas. | Must | Un grupo sin sello ve el botón "Crear campaña" deshabilitado y el servidor rechaza la petición. |
| RF-18 | El grupo crea una campaña con título, descripción, meta, presupuesto, entregables e hitos. | Must | Los campos obligatorios se validan al subir la campaña (RF-22). El plazo de financiación lo fija RS al publicar (propuesto; RF-26). Se puede guardar como "Borrador" con campos incompletos. |
| RF-19 | El presupuesto debe ser igual o mayor al presupuesto mínimo configurado. | Must | Para el MVP, el mínimo inicial es $200.000 COP; el administrador puede modificarlo. Un presupuesto menor al mínimo muestra error y la campaña no puede subirse (puede seguir como borrador). |
| RF-20 | La suma de los montos de los hitos debe ser igual al presupuesto de la campaña. | Must | Ejemplo del caso real: 500.000 + 250.000 + 250.000 = 1.000.000 se acepta. Cualquier otra suma se rechaza con el total faltante o sobrante. La suma se valida en COP. Al convertir a USDC con la tasa congelada, la diferencia de redondeo se ajusta en el último hito (propuesto). |
| RF-21 | El grupo edita la propuesta (entregables e hitos) mientras la campaña está en "Borrador", "Subida" o "Rechazada". | Must | Los cambios se guardan y no se pierden al volver a la pantalla. Cuando el grupo reenvía la versión corregida, la campaña pasa a "Corregida (pendiente de aprobación)" y queda pendiente de una nueva revisión de RS. En "En revisión", "Corregida (pendiente de aprobación)", "Aprobada" y "Descartada", los campos están de solo lectura. |
| RF-22 | El grupo sube la campaña (Borrador → Subida) y la envía a revisión (Subida → En revisión). También puede reenviar una campaña corregida (Rechazada → Corregida (pendiente de aprobación)). | Must | Al subir o reenviar se aplican las validaciones de RF-19 y RF-20. Un borrador inválido no puede subirse. Un borrador es visible solo para su grupo, no para RS ni donadores. Cada cambio de estado queda registrado con fecha y usuario. |
| RF-23 | RS aprueba, rechaza con observaciones o descarta definitivamente con motivo una campaña durante la revisión. | Must | Si RS rechaza la campaña para solicitar ajustes, registra las observaciones y cambia su estado a "Rechazada". Cuando el grupo realiza las correcciones, la envía como "Corregida (pendiente de aprobación)" para una nueva decisión de RS. Desde ese estado, RS puede aprobarla, volver a rechazarla con observaciones o descartarla definitivamente con motivo (propuesto). La aprobación cambia el estado a "Aprobada"; el descarte, a "Descartada" (propuesto). |
| RF-24 | Al aprobar, el sistema crea un escrow multi-release con Trustless Work: uno por campaña, un release por hito, RS como aprobador y resolutor de disputas, y el grupo como receptor. | Must | Se guarda el identificador del escrow y el hash de su creación. Cada hito del escrow coincide en monto con el hito en la base de datos. |
| RF-25 | El sistema registra el historial de estados y observaciones de cada campaña. | Should | La vista de RS y del grupo muestra todas las transiciones con fecha, usuario y comentario, incluidas las devoluciones con observaciones, los reenvíos y los descartes con motivo (propuesto). |
| RF-26 | RS publica una campaña aprobada para que sea visible a donadores (propuesto). | Must | Al publicar, RS fija el plazo de financiación (propuesto). La tasa COP/USD la ingresa manualmente el administrador (parámetro del sistema) y el sistema la congela para la campaña **al aprobarla**, cuando se crea el escrow (RF-24), porque los montos de los hitos se fijan en USDC en ese momento; la publicación conserva esa tasa y no la modifica. Solo las campañas "Publicadas" aparecen en el listado público. |
| RF-27 | Donaciones en especie (opcional). Un donador verificado registra un aporte en especie (bienes o servicios) asociado a una campaña, con descripción y valor estimado. RS lo valida. El diseño completo (custodia, anclas on-chain y vistas) está en la sección 3.10 (RF-51 a RF-58; propuesto). | Could | El aporte queda en estado "Registrada" hasta que RS lo valide. No se usa para liberar fondos ni se suma a los montos en USDC. Solo puede escribirse en la cadena el ancla definida en RF-55 (hash y etiqueta, sin datos personales). |

### 3.5 Donación y liberación por hitos

| ID | Requisito | Prioridad | Criterios de aceptación |
|---|---|---|---|
| RF-28 | Un donador verificado aporta a una campaña publicada usando USDC testnet desde su wallet. | Must | La transacción de fondeo del escrow se firma en la wallet del donador. El monto aparece como "recibido" en la campaña tras confirmarse en testnet. |
| RF-29 | El sistema registra cada aporte con donador (o "anónimo" si lo elige, propuesto), monto, hash de transacción y fecha. | Must | El registro off-chain tiene los datos personales. La cadena solo tiene dirección de wallet, monto y hash. |
| RF-30 | El sistema atribuye proporcionalmente a cada donante el monto de cada hito liberado, según el porcentaje que representa su aporte sobre el total recaudado de la campaña. | Should | Se aplica la misma proporción a cada hito liberado. La suma de las atribuciones de un hito debe ser igual al monto liberado de ese hito. |
| RF-31 | El grupo sube evidencia para un hito: archivo (foto o documento), descripción y fecha. | Must | El archivo se guarda en Railway Bucket. Se calcula su hash SHA-256 y se guarda junto con la evidencia. Se rechazan formatos y tamaños no permitidos (ver RNF-10). |
| RF-32 | El grupo confirma en el formulario que la evidencia cumple la política de privacidad (sin rostros identificables de menores o protegidos, sin PII). | Must | El envío no se completa sin la confirmación. La confirmación queda registrada. |
| RF-33 | RS revisa la evidencia y la aprueba o la rechaza con motivo. | Must | Al aprobar, la evidencia pasa a "Aprobada". Al rechazar, pasa a "Rechazada" y el grupo puede subir una nueva evidencia para ese hito. |
| RF-34 | Al aprobar la evidencia, el sistema libera el hito en el escrow (Trustless Work) y registra el hash de la transacción de liberación y el monto. | Must | El monto liberado en testnet coincide con el monto del hito. El hito pasa a "Liberado" y el monto aparece como "liberado" en la campaña. |
| RF-35 | Cuando todos los hitos están liberados, la campaña pasa a "Completada". | Must | Ningún hito en "Pendiente" o "Evidencia en revisión" al completar la campaña. |
| RF-36 | RS emite el certificado de donación de cada aporte, con el hash de la transacción. | Must | El certificado incluye: nombre del donador (o "anónimo"), monto, campaña, fecha, emisor (RS) y hash de la transacción de fondeo. Se puede descargar en PDF (propuesto). |

### 3.6 Transparencia

| ID | Requisito | Prioridad | Criterios de aceptación |
|---|---|---|---|
| RF-37 | La página pública de campaña muestra monto recibido, liberado y pendiente, y la lista de hitos con su evidencia. | Must | Los montos coinciden con los registros de aportes y liberaciones. Las fotos mostradas cumplen RNF-02. |
| RF-38 | El donador ve el historial de sus aportes, el estado de cada hito y la evidencia asociada (fotos). | Must | Un donador no ve los aportes de otros donadores, excepto en las vistas públicas agregadas. |
| RF-39 | RS ve el seguimiento de todas las donaciones: recibidas, liberadas y pendientes, por campaña y por donador. | Must | Los totales de la vista de RS coinciden con la suma de la vista pública de cada campaña. |
| RF-40 | Cada registro on-chain muestra un enlace a la transacción en el explorador de testnet (propuesto). | Should | Cada hash de fondeo, liberación o emisión de sello tiene enlace visible. |
| RF-41 | Exportar el seguimiento de donaciones de RS a CSV (propuesto). | Could | El archivo tiene una fila por aporte o liberación con fecha, campaña, monto, estado y hash. |

### 3.7 Auditoría

| ID | Requisito | Prioridad | Criterios de aceptación |
|---|---|---|---|
| RF-42 | El sistema registra las acciones de aprobación (cursos, habilitación, campañas, evidencias, verificación de donadores) con usuario y fecha. | Should | Cada acción de RS aparece en el registro de auditoría del administrador. |

### 3.8 Autonomía y portafolio del grupo

| ID | Requisito | Prioridad | Criterios de aceptación |
|---|---|---|---|
| RF-43 | El grupo mantiene un perfil de portafolio e identidad (descripción, línea temática, logo, fotos sin PII e historia de impacto), editable por él mismo (propuesto). | Should | El grupo edita su perfil sin intervención de RS. Los datos personales solo se guardan off-chain. |
| RF-44 | El grupo descarga su portafolio en PDF (propuesto). | Could | El PDF contiene los datos del perfil de RF-43. |
| RF-45 | Cada campaña puede asociarse a una línea temática y a uno o más ODS (propuesto). | Should | Los campos son opcionales. La línea temática y los ODS son visibles en la página pública de la campaña. |
| RF-46 | El grupo exporta la propuesta de campaña (meta, presupuesto, entregables e hitos) en PDF para usarla en convocatorias externas (propuesto). | Could | El PDF muestra meta, presupuesto, entregables e hitos de la campaña. |
| RF-47 | Vista financiera simple para el grupo: recibido, liberado y pendiente por campaña. Se apoya en RF-37. No es contabilidad, que sigue fuera de alcance (propuesto). | Could | Los montos coinciden con los de RF-37 y solo muestran datos de la plataforma. |
| RF-48 | RS carga un diagnóstico inicial del grupo (formulario corto de capacidades y brechas) al inicio del fortalecimiento (propuesto). | Could | El diagnóstico queda asociado al grupo y registra quién lo cargó y cuándo. |

### 3.9 Cancelación y destino de fondos no liberados

| ID | Requisito | Prioridad | Criterios de aceptación |
|---|---|---|---|
| RF-49 | Destino de fondos no liberados (propuesto). Si una campaña se cancela, o su plazo de financiación vence sin alcanzar la meta, los fondos no liberados a hitos no se devuelven a los donadores: pasan al Fondo de RS para financiar otras campañas. Si RS rechaza definitivamente una evidencia tras las correcciones, puede cancelar la campaña; el hito no se reemplaza. La disputa del escrow no sirve para revisar el rechazo: solo es el mecanismo para sacar los fondos después de cancelar. La cancelación la decide RS; no hay cancelación automática. | Must | (a) Antes de firmar un aporte, la pantalla de donación muestra un aviso: si la campaña se cancela o no alcanza su meta, los fondos no liberados pasan al Fondo de RS para otras campañas. (b) La cancelación cambia el estado a "Cancelada" con motivo registrado. Los fondos ya liberados a hitos aprobados no cambian. (c) Los fondos no liberados se sacan del escrow hito por hito con firmas en la wallet (consistente con RNF-04): se abre la disputa (la firma el grupo, porque el resolutor no puede abrirla; en escrows nuevos puede hacerlo una wallet de plataforma aparte), RS la resuelve a favor del Fondo de RS y, si queda sobrante, lo retira. El protocolo descuenta aprox. 0,3 % de lo que recibe el Fondo. (d) La transferencia no puede hacerse sin registro: queda en el registro de auditoría (RF-42) con usuario, fecha y hash, y se muestra en la página pública de transparencia. (e) La vista del donador y la página pública muestran la cancelación y el destino de los fondos no liberados, con el hash de la transacción. |
| RF-50 | El sistema registra las transferencias de fondos no liberados al Fondo de RS a partir de la transacción verificada en la red (propuesto). | Should | No se digitan montos ni hashes: el sistema los toma de la transacción firmada y confirmada en testnet, guarda el monto que salió del escrow, enlaza el hash al explorador (RF-40) y lo muestra en la transparencia de la campaña. Lo que aún no se ha trasladado figura como pendiente. |

### 3.10 Donaciones en especie y custodia (propuesto)

Diseño de v0.5 (issue #28). La pregunta 21 (ancla on-chain) se decidió: se incluye. La pregunta 20 (quién inicia la donación) se decidió el 20-dic-2026: la inicia un donador verificado y el grupo confirma la recepción. Todo lo de esta sección es **Could** y no afecta el recorrido principal de donación en USDC.

| ID | Requisito | Prioridad | Criterios de aceptación |
|---|---|---|---|
| RF-51 | Un donador verificado registra una donación en especie para una campaña publicada o en ejecución: descripción, categoría, cantidad, valor estimado propuesto, soporte opcional (cotización o factura), municipio de entrega y fecha prevista. | Could | La donación queda en estado "Registrada". El donador solo ve las suyas. El registro no mueve fondos ni modifica el presupuesto, la meta ni los hitos de la campaña. |
| RF-52 | RS valida o rechaza la donación. Al validar, confirma o ajusta el valor estimado y puede asociarla a un entregable de la campaña. Al rechazar, registra el motivo. | Could | Estados: "Registrada" a "Validada" o "Rechazada" (final, con motivo). Al validar se crea el ancla de validación (RF-55). El valor validado nunca se suma a los USDC recibidos. |
| RF-53 | La custodia se registra como movimientos: estado, zona general (municipio o barrio), detalle del lugar (privado), usuario, fecha y hora, y hash de evidencia opcional. | Could | Estados de la donación: Registrada, Rechazada, Validada (con el donador), En tránsito, Entregada (en poder del grupo), En uso y Cancelada. Solo se avanza en ese orden; no se pueden saltar pasos. Cada movimiento queda en el registro de auditoría (RF-42). |
| RF-54 | El grupo receptor confirma la entrega con evidencia (foto o acta) y RS revisa su privacidad antes de aceptarla. | Could | La evidencia sigue RNF-02 y RNF-06 (sin rostros identificables de menores; hash SHA-256 al subirla). Sin confirmación del grupo la donación no pasa a "Entregada". Al aceptar se crea el ancla de entrega (RF-55). |
| RF-55 | Ancla on-chain: RS firma en su wallet una transacción `manageData` con el nombre `renova:esp:<id corto>:<paso>:<AAAAMMDDThhmmZ>:<código DANE del municipio>` y como valor el hash SHA-256 del registro off-chain en ese paso. Hay un ancla al validar y otra al confirmar la entrega. | Could | La cadena no recibe nombres, contactos, direcciones ni descripciones, solo la etiqueta y el hash (consistente con RNF-01 ampliado; ver pregunta 21). La transacción no transfiere valor ni libera fondos. El hash de la transacción se guarda, se muestra y enlaza al explorador de testnet (RF-40, RNF-07). Cualquiera puede recalcular el hash del registro y compararlo con el de la cadena. |
| RF-56 | Vistas de seguimiento: el donador ve el historial completo de sus donaciones con fotos aprobadas; el grupo y RS ven el detalle del lugar (el donador solo el que él mismo escribió); el público ve una sección aparte "Donaciones en especie" con descripción general, valor estimado, estado, municipio y enlaces a las anclas. | Could | La vista pública no muestra nombres de donadores ni el detalle del lugar. Los valores en especie se muestran separados de lo recibido en USDC y rotulados como "valor estimado, no verificado en cadena". |
| RF-57 | RS recibe una alerta en su bandeja de seguimiento cuando una donación lleva en "En tránsito" más de N días (parámetro configurable, 15 por defecto) o una validada sin movimiento por más de M días. | Could | La alerta aparece en la bandeja de pendientes de RS y enlaza a la donación. Los umbrales se configuran sin cambiar código (RNF-14). |
| RF-58 | RS emite una constancia de donación en especie descargable en PDF, con descripción, valor estimado, fechas y enlace al ancla. | Could | La constancia indica que no es un recibo tributario. Solo se emite para donaciones en estado "Entregada" o "En uso". |

**Reglas generales de la sección 3.10**

- La custodia es **declarativa y con evidencia**: demuestra que un bien estuvo en un lugar según el registro y la evidencia revisada, no que siga allí. No hay rastreo físico automático.
- Una donación "Rechazada" o "Cancelada" queda registrada; las anclas ya escritas en la cadena no se pueden borrar y el registro off-chain lo indica.
- Solo RS firma las anclas, consistente con RNF-04 (la plataforma nunca guarda claves privadas).
- El lugar exacto (dirección, sede, bodega) vive solo en la base de datos y lo ven el grupo, RS y el donador.

---

## 4. Requisitos no funcionales

| ID | Categoría | Requisito | Prioridad |
|---|---|---|---|
| RNF-01 | Privacidad | Ningún dato personal (nombres, documentos, teléfonos, correos, direcciones) se escribe en Stellar. On-chain solo puede haber: direcciones de wallet, montos, hashes SHA-256 de evidencias, el Sello Renova y los identificadores de escrow y transacción y, en las anclas de donaciones en especie (RF-55, propuesto), una etiqueta con paso, fecha y hora UTC y código de municipio. Nunca texto libre del grupo ni del donador. | Must |
| RNF-02 | Privacidad de menores | Las fotos de evidencia no pueden mostrar rostros identificables de menores. Si la foto incluye menores, debe estar protegida (por ejemplo, con desenfoque) antes de publicarse. El protocolo de protección se aplica en revisión de RS. | Must |
| RNF-03 | Red | Todas las operaciones se ejecutan en Stellar testnet con USDC testnet. La configuración de red es un parámetro, y no hay soporte de mainnet en esta versión. | Must |
| RNF-04 | Seguridad de claves | La plataforma nunca guarda claves privadas ni frases semilla. Las firmas se hacen en la wallet del usuario. Las credenciales de servicios se guardan como variables de entorno. | Must |
| RNF-05 | Autenticación | Las rutas privadas exigen sesión válida. Las acciones de RS y Admin se validan en el servidor, no solo en la interfaz. | Must |
| RNF-06 | Integridad de evidencia | El hash SHA-256 de cada evidencia se calcula al subirla. Cualquier verificación posterior debe reproducir el mismo hash para el archivo original. | Must |
| RNF-07 | Trazabilidad | Cada operación on-chain (creación de escrow, fondeo, liberación, emisión y revocación del sello) guarda el hash de transacción y se muestra en la interfaz. | Must |
| RNF-08 | Verificabilidad pública | El Sello Renova, los escrows y las liberaciones se pueden verificar en testnet sin cuenta en la plataforma. | Must |
| RNF-09 | Rendimiento | Las páginas principales cargan en menos de 3 segundos con conexión móvil típica (propuesto). | Should |
| RNF-10 | Evidencias | Formatos aceptados: JPG, PNG y PDF. Tamaño máximo por archivo: 5 MB (propuesto). | Must |
| RNF-11 | Usabilidad | La interfaz está en español y es utilizable en teléfono y computador (diseño responsivo). | Must |
| RNF-12 | Errores de red | Si una transacción de Stellar falla o queda pendiente, la interfaz muestra el estado y permite reintentar sin duplicar el registro. | Should |
| RNF-13 | Disponibilidad para demo | La versión entregada debe ejecutarse con datos de prueba precargados para la demostración. | Must |
| RNF-14 | Configurabilidad | Cursos, presupuesto mínimo y parámetros de campaña se configuran sin cambiar código. | Should |

---

## 5. Modelo de datos

La columna "Ubicación" indica dónde vive el dato. Off-chain significa PostgreSQL o Railway Bucket. On-chain significa Stellar testnet. Los datos personales solo pueden estar off-chain.

| Entidad | Ubicación | Campos principales | Notas |
|---|---|---|---|
| Usuario | Off-chain | id, rol, estado, nombre, contacto, dirección de wallet | La dirección de wallet es el vínculo con la cadena. Sin datos personales en la cadena. |
| Grupo beneficiario | Off-chain | id, nombre de organización, usuario responsable, estado de habilitación | Dato personal de responsables fuera de la cadena. |
| Curso | Off-chain | id, nombre, activo | Catálogo configurable (RF-06). |
| Progreso de curso | Off-chain | grupo, curso, completado, fecha, responsable RS | Base para RF-10 y RF-11. |
| Sello Renova | On-chain: activo RENOVA, trustline, transacción de emisión (hash). Off-chain: registro de emisión, certificado. | código de activo, emisor, wallet del grupo, banderas, hash | Verificable en testnet (RF-15). |
| Campaña | Off-chain | id, grupo, título, descripción, meta, presupuesto, plazo de financiación, tasa COP/USD congelada al aprobar, estado, observaciones | Estados en la sección 6.2. El plazo de financiación lo fija RS al publicar (RF-26). La tasa COP/USD la ingresa el administrador y se congela al aprobar la campaña, al crear el escrow (RF-24, RF-26); el grupo no ingresa ninguno de los dos. |
| Entregable | Off-chain | id, campaña, descripción | Lista de la propuesta. |
| Hito | Off-chain (monto, descripción, estado). On-chain (release del escrow, monto y hash de liberación). | id, campaña, orden, monto, estado | Un hito equivale a un release del escrow (RF-24). |
| Escrow | On-chain | identificador de contrato, campaña, aprobador (RS), receptor (grupo) | Uno por campaña (propuesto). |
| Aporte (donación) | Off-chain (donador, registro). On-chain (wallet, monto, hash de fondeo). | id, campaña, donador, monto, hash, fecha | Base del seguimiento (RF-39). |
| Donador | Off-chain | id, nombre o razón social, contacto, estado de verificación | Datos personales solo off-chain. Solo la wallet se ve en la cadena. |
| Atribución por donante | Off-chain | aporte, hito, monto atribuido | Se calcula proporcionalmente sobre el total recaudado de la campaña y se aplica a cada hito liberado (RF-30). |
| Evidencia | Off-chain (archivo en Storage, descripción, confirmación de privacidad, estado). On-chain: hash SHA-256 (referencia). | id, hito, archivo, hash, estado, revisor | El archivo puede contener menores; por eso no se publica sin protección (RNF-02). |
| Liberación de hito | On-chain (hash y monto). Off-chain (registro y usuario que aprobó). | hito, evidencia, monto, hash | Dispara la actualización de la campaña. |
| Certificado de donación | Off-chain (PDF). Referencia al hash de transacción. | aporte, hash, fecha, emisor | Emitido por RS (RF-36). |
| Donación en especie | Off-chain | id, campaña, entregable (opcional), donador, descripción, categoría, cantidad, valor estimado y valor validado, municipio, estado, fecha | Opcional (RF-27, RF-51, RF-52). El valor nunca se suma a los USDC. |
| Movimiento de custodia | Off-chain | id, donación, estado, zona general, detalle del lugar (privado), usuario, fecha y hora, hash de evidencia | Propuesto (RF-53, RF-54). El detalle del lugar lo ven grupo y RS; el donador solo el que él mismo escribió. |
| Ancla de donación en especie | On-chain (transacción `manageData`: etiqueta y hash). Off-chain (registro y hash de transacción). | donación, paso (validación o entrega), etiqueta, hash del registro, hash de transacción | Propuesto (RF-55). Sin datos personales; no transfiere valor. |
| Registro de auditoría | Off-chain | acción, usuario, fecha, entidad | Propuesto (RF-42). |
| Portafolio del grupo | Off-chain | id, grupo, descripción, línea temática, logo, fotos, historia de impacto | Propuesto (RF-43). Sin PII en fotos (RNF-02). |
| Línea temática y ODS de campaña | Off-chain | campaña, línea temática, ODS | Propuesto (RF-45). Campos opcionales. |
| Diagnóstico del grupo | Off-chain | id, grupo, capacidades, brechas, fecha, responsable RS | Propuesto (RF-48). |

---

## 6. Flujos y casos de uso principales

### 6.1 Flujos

**UC-01 Habilitación del grupo (cubre RF-07 a RF-15)**

1. RS marca los cursos completados del grupo.
2. El grupo ve su progreso. Con todos los cursos completados, el sistema avisa a RS.
3. RS aprueba la habilitación.
4. El grupo crea la trustline del activo RENOVA desde su wallet.
5. RS autoriza la trustline y emite el Sello Renova.
6. El grupo ve su certificado. La página pública de verificación muestra el sello.

**UC-02 Crear, revisar y aprobar una campaña (cubre RF-17 a RF-26)**

1. El grupo con sello crea la campaña con meta, presupuesto, entregables e hitos.
2. El sistema valida el presupuesto mínimo y la suma de hitos.
3. El grupo envía a revisión.
4. RS revisa. Puede aprobarla, devolverla con observaciones (la campaña pasa a "Rechazada") o descartarla definitivamente con motivo (la campaña pasa a "Descartada"; propuesto).
5. Si la devuelve, el grupo edita la propuesta y la reenvía. La campaña pasa a "Corregida (pendiente de aprobación)" y RS la decide de nuevo (aprobar, devolver o descartar).
6. Tras la aprobación, el sistema crea el escrow multi-release en Trustless Work.
7. RS publica la campaña.

**Ejemplo del caso real (referencia):** un grupo de niños que bailan mientras recogen residuos necesita tambores y un equipo de sonido por 1.000.000 COP. Propone tres hitos: 500.000 + 250.000 + 250.000. El administrador mantiene manualmente la tasa COP/USD, que queda congelada para esa campaña cuando RS la aprueba y se crea el escrow. Para el MVP se usa la equivalencia operativa de 1 USDC = 1 USD.

**UC-03 Donar a una campaña (cubre RF-28, RF-29)**

1. El donador (verificado por RS si es externo) inicia sesión con su wallet.
2. Elige una campaña publicada y el monto.
3. Antes de firmar, lee el aviso sobre el destino de los fondos no liberados (RF-49) y firma el fondeo del escrow en su wallet.
4. El sistema confirma la transacción, registra el aporte y actualiza el monto recibido.
5. RS emite el certificado de donación (RF-36).

**UC-04 Liberar un hito con evidencia (cubre RF-31 a RF-35)**

1. El grupo elige un hito y sube la evidencia (archivo, descripción y confirmación de privacidad).
2. El sistema calcula el hash SHA-256 y guarda la evidencia como "En revisión".
3. RS revisa la evidencia y la aprueba o rechaza con motivo.
4. Si la aprueba, el sistema libera el hito en el escrow y registra el hash y el monto.
5. El monto liberado aparece en la campaña y en la vista del donador (con la foto de evidencia).
6. Si era el último hito, la campaña pasa a "Completada".
7. Si RS rechaza definitivamente la evidencia después de las correcciones, puede cancelar la campaña (UC-06). El hito no se reemplaza.

**UC-05 Consultar transparencia (cubre RF-37 a RF-41)**

1. El donador revisa sus aportes, el estado de cada hito y su evidencia.
2. Cualquier visitante consulta la página pública de la campaña (recibido, liberado, pendiente).
3. RS consulta el seguimiento de todas las donaciones por campaña y por donador.

**UC-06 Cancelar campaña y destinar fondos no liberados (cubre RF-49, RF-50)**

1. RS cancela la campaña con motivo: por plazo vencido sin alcanzar la meta, por detención durante la ejecución o por rechazo definitivo de una evidencia.
2. El sistema cambia el estado a "Cancelada" y registra el motivo. Los hitos ya liberados no cambian.
3. Por cada hito sin liberar con saldo, el grupo firma la apertura de la disputa (o la wallet de disputas de la plataforma, si el escrow la tiene) y RS la resuelve a favor del Fondo de RS firmando como resolutor. El sobrante lo retira RS. El protocolo descuenta aprox. 0,3 % de lo que recibe el Fondo.
4. El sistema verifica cada transacción en la red y registra automáticamente el monto y el hash, también en el registro de auditoría.
5. La vista del donador y la página pública de transparencia muestran que los fondos no liberados pasaron al Fondo de RS, con el hash.

**UC-07 Donación en especie con custodia (cubre RF-27, RF-51 a RF-58; propuesto)**

1. Un donador verificado registra la donación en especie: descripción, cantidad, valor estimado, municipio y fecha prevista.
2. RS la revisa. Puede rechazarla con motivo, o validarla confirmando o ajustando el valor. Al validar, firma el ancla de validación y el sistema muestra su hash.
3. El donador (o quien transporta) registra "En tránsito" con la fecha y la zona general.
4. El grupo receptor confirma la recepción y sube evidencia (foto o acta).
5. RS revisa la privacidad de la evidencia, la acepta y firma el ancla de entrega. La donación pasa a "Entregada".
6. El grupo puede marcarla "En uso" cuando la aplica a la campaña. RS puede emitir la constancia (RF-58).
7. Si algo queda detenido, RS recibe la alerta de la bandeja (RF-57) y puede cancelar la donación con motivo.

### 6.2 Estados de campaña y transiciones

Los estados del flujo de revisión son **Borrador, Subida, En revisión, Rechazada, Corregida (pendiente de aprobación), Aprobada y Descartada (propuesto)**. "Rechazada" representa la devolución con observaciones para que el grupo realice ajustes; no es un cierre definitivo. "Descartada" es el cierre definitivo de una campaña que RS no aprueba (propuesto).

| Estado | Tipo | Significado | Transición | Quién la dispara |
|---|---|---|---|---|
| Borrador | Base | Campaña en preparación, visible solo para el grupo; admite datos incompletos. | Borrador → Subida | Grupo (sube la campaña; se validan los campos) |
| Subida | Base | Campaña cargada por el grupo, editable. | Subida → En revisión | Grupo (envía a revisión) |
| En revisión | Base | Pendiente de decisión de RS. | En revisión → Aprobada; En revisión → Rechazada; En revisión → Descartada | RS (aprueba, devuelve con observaciones o descarta con motivo) |
| Rechazada | Operativo | Campaña devuelta por RS con observaciones; editable por el grupo. No es un cierre. | Rechazada → Corregida (pendiente de aprobación) | Grupo (realiza los ajustes y reenvía) |
| Corregida (pendiente de aprobación) | Base | El grupo realizó los ajustes solicitados y la campaña espera una nueva decisión de RS. | Corregida (pendiente de aprobación) → Aprobada; Corregida (pendiente de aprobación) → Rechazada; Corregida (pendiente de aprobación) → Descartada | RS (decide directamente) |
| Aprobada | Base | Campaña aprobada por RS; escrow creado. | Aprobada → Publicada | RS (publica) |
| Descartada | Propuesto | Campaña descartada por RS de forma definitiva, con motivo registrado. | Ninguna (final) | RS (con motivo) |
| Publicada | Propuesto | Visible a donadores; acepta aportes hasta alcanzar la meta o vencer el plazo de financiación fijado por RS (propuesto). | Publicada → En ejecución; Publicada → Cancelada | Sistema (meta alcanzada); RS (cancela, p. ej. con el plazo vencido sin alcanzar la meta) |
| En ejecución | Propuesto | Meta de financiación alcanzada; hitos en curso según el cronograma establecido. | En ejecución → Completada; En ejecución → Cancelada | Sistema (todos los hitos liberados); RS o Admin (detiene la campaña, para Cancelada) |
| Completada | Propuesto | Todos los hitos liberados. | Ninguna (final) | No aplica |
| Cancelada | Propuesto | Campaña detenida, con motivo registrado: el plazo de financiación venció sin alcanzar la meta, RS o Admin la detuvo durante la ejecución, o RS la canceló tras el rechazo definitivo de una evidencia (RF-49). Los fondos no liberados no se devuelven a los donadores: pasan al Fondo de RS, con firmas en el escrow (disputa y resolución; consistente con RNF-04). Los fondos ya liberados a hitos aprobados no se afectan. | Publicada → Cancelada; En ejecución → Cancelada | RS o Admin, con categoría de motivo (plazo vencido, campaña detenida o evidencia rechazada); no es automática |

**Nota de implementación (propuesto):** el código actual (`src/lib/dominio/campanas.ts`) usa "corregida" como devolución y "rechazada" como estado final; debe migrarse a este modelo.

---

## 7. Matriz de trazabilidad rol x funcionalidad

Leyenda: **A** = administra y configura; **G** = gestiona, aprueba o verifica; **C** = crea o envía; **S** = sube evidencia o recibe; **V** = ve; **D** = dona; **—** = no aplica.

| Área | RF | Admin | RS | Grupo | Donador | Público |
|---|---|---|---|---|---|---|
| Acceso | RF-01 Gestión de usuarios y roles | A | — | — | — | — |
| Acceso | RF-02 Cuentas RS y Admin precreadas | A | — | — | — | — |
| Acceso | RF-03 Inicio de sesión con wallet | V | V | V | V | — |
| Acceso | RF-04 Registro de grupo y donador | — | — | C | C | — |
| Acceso | RF-05 Verificación de donador externo | V | G | — | — | — |
| Acceso | RF-06 Configuración de parámetros | A | — | — | — | — |
| Fortalecimiento | RF-07 Catálogo de cursos | V | V | V | — | — |
| Fortalecimiento | RF-08 Marcar curso completado | — | G | — | — | — |
| Fortalecimiento | RF-09 Desmarcar curso | — | G | — | — | — |
| Fortalecimiento | RF-10 Progreso del grupo | V | V | V | — | — |
| Habilitación | RF-11 Aviso de listo para habilitación | V | V | V | — | — |
| Habilitación | RF-12 Aprobar habilitación | — | G | — | — | — |
| Habilitación | RF-13 Emitir Sello Renova | — | G | S | — | — |
| Habilitación | RF-14 Certificado del sello | — | V | V | — | — |
| Habilitación | RF-15 Verificar sello | V | V | V | V | V |
| Habilitación | RF-16 Revocar sello | — | G | — | — | — |
| Campaña | RF-17 Restricción a grupos con sello | V | V | C | — | — |
| Campaña | RF-18 Crear campaña | — | — | C | — | — |
| Campaña | RF-19 Validar presupuesto mínimo | V | V | V | — | — |
| Campaña | RF-20 Validar suma de hitos | V | V | V | — | — |
| Campaña | RF-21 Editar propuesta | — | — | C | — | — |
| Campaña | RF-22 Enviar a revisión | — | — | C | — | — |
| Campaña | RF-23 Aprobar, rechazar con observaciones o descartar | — | G | — | — | — |
| Campaña | RF-24 Crear escrow | — | G | V | — | — |
| Campaña | RF-25 Historial de estados | V | V | V | — | — |
| Campaña | RF-26 Publicar campaña | — | G | — | — | — |
| Campaña | RF-27 Donación en especie (opcional) | — | G | C | C | — |
| Donación | RF-28 Aportar a campaña | — | D | — | D | — |
| Donación | RF-29 Registrar aporte | — | V | V | V | — |
| Donación | RF-30 Atribución por donante | — | V | — | V | — |
| Donación | RF-31 Subir evidencia | — | — | S | — | — |
| Donación | RF-32 Confirmar privacidad de evidencia | — | — | C | — | — |
| Donación | RF-33 Aprobar o rechazar evidencia | — | G | — | — | — |
| Donación | RF-34 Liberar hito | — | G | V | V | V |
| Donación | RF-35 Completar campaña | — | G | V | V | V |
| Donación | RF-36 Certificado de donación | — | G | — | V | — |
| Transparencia | RF-37 Página pública de campaña | V | V | V | V | V |
| Transparencia | RF-38 Historial del donador | — | — | — | V | — |
| Transparencia | RF-39 Seguimiento de todas las donaciones | V | V | — | — | — |
| Transparencia | RF-40 Enlaces a transacciones | V | V | V | V | V |
| Transparencia | RF-41 Exportar CSV | — | V | — | — | — |
| Auditoría | RF-42 Registro de auditoría | V | — | — | — | — |
| Autonomía | RF-43 Portafolio e identidad del grupo | V | V | C | — | V |
| Autonomía | RF-44 Descargar portafolio en PDF | — | — | C | — | — |
| Autonomía | RF-45 Línea temática y ODS de campaña | — | V | C | — | V |
| Autonomía | RF-46 Exportar propuesta de campaña en PDF | — | V | C | — | — |
| Autonomía | RF-47 Vista financiera simple del grupo | V | V | V | — | — |
| Autonomía | RF-48 Diagnóstico inicial del grupo | V | G | V | — | — |
| Cancelación | RF-49 Destino de fondos no liberados | V | G | V | V | V |
| Cancelación | RF-50 Registro de la transferencia al Fondo de RS | V | G | — | — | V |
| En especie | RF-51 Registrar donación en especie | — | V | V | C | — |
| En especie | RF-52 Validar o rechazar | — | G | V | V | — |
| En especie | RF-53 Custodia y movimientos | V | G | C | C | — |
| En especie | RF-54 Confirmar entrega con evidencia | — | G | S | — | — |
| En especie | RF-55 Ancla on-chain | V | G | V | V | V |
| En especie | RF-56 Vistas de seguimiento | V | V | V | V | V |
| En especie | RF-57 Alertas de tránsito demorado | — | V | — | — | — |
| En especie | RF-58 Constancia de donación en especie | — | G | — | V | — |

---

## 8. Fuera de alcance

- Plataforma de aprendizaje: no hay videos, lecciones, evaluaciones ni certificados académicos. Los cursos son solo checklist.
- Verificación automatizada de donantes (AML/KYC). La hace RS como paso previo.
- Mainnet de Stellar y dinero real.
- Pasarelas de pago con tarjeta, PSE o efectivo. La conversión de pesos a USDC no se automatiza.
- Donaciones con dólares digitales desde cualquier país, salvo que se defina como mejora opcional.
- Contratos Soroban propios. Se usa Trustless Work (propuesto).
- Aplicación móvil nativa. Solo web responsiva.
- Mensajería entre usuarios y notificaciones por correo o WhatsApp.
- Gestión contable o tributaria de las organizaciones (RF-47 solo muestra montos de la plataforma).
- Rastreo físico automático de bienes (GPS, QR o IoT) y recibos con validez tributaria para donaciones en especie.

**Mejoras opcionales (Could, sin compromiso):**
- Revisión de evidencia asistida por IA.
- Visualización de equivalencia en COP para montos en USDC.

---

## 9. Preguntas abiertas

1. **Meta y presupuesto:** ¿son el mismo monto o la meta puede ser mayor que el presupuesto (por ejemplo, con margen para imprevistos)? **Resuelta en v0.6:** la meta son personas o unidades beneficiadas; el monto a recaudar sale del presupuesto y sus hitos.
2. **Hito o evidencia rechazada definitivamente:** ¿qué procedimiento aplica si RS no acepta la evidencia de un hito después de las correcciones? ¿Se abre una disputa, se reemplaza el hito o se reembolsan fondos? **Resuelta en v0.4:** el grupo puede volver a enviar evidencia para el hito. Si RS la rechaza definitivamente, RS puede cancelar la campaña (estado "Cancelada", con motivo registrado). Los hitos no se reemplazan y no se abre disputa por este motivo, porque el escrow multi-release fija sus hitos al crearse (RF-49, UC-06).
3. **Trustline y AUTH_REQUIRED:** con AUTH_REQUIRED, el grupo debe crear la trustline y RS debe autorizarla antes de recibir el sello. ¿Es aceptable este paso manual en la demo? Validar en la documentación de Stellar.
4. **CLAWBACK:** en Stellar, la revocación suele requerir que la cuenta emisora también tenga AUTH_REVOCABLE. Validar si esa bandera es necesaria además de CLAWBACK.
5. **Certificado del Sello:** ¿el certificado es un PDF generado por la plataforma o solo la página de verificación?
6. **Anonimato del donador:** ¿el donador puede aparecer como "anónimo" en las vistas públicas? ¿Y en el certificado?
7. **Privacidad de evidencia:** ¿el desenfoque de rostros de menores es responsabilidad del grupo o de RS? ¿Se exige una herramienta de desenfoque en la plataforma?
8. **Wallet de RS y de Admin:** ¿qué cuenta Stellar de testnet emite RENOVA y aprueba escrows? ¿Quién la custodia?
9. **Donaciones en especie:** ¿se incluyen en la demo (opcional) y cómo se valoran? **Propuesta en v0.5:** sí como diseño opcional (sección 3.10); el donador propone el valor, RS lo valida con soporte y nunca se suma a los USDC.
10. **Cursos:** ¿la lista final de cursos es exactamente marketing digital, formulación de proyectos y contabilidad, o habrá más?
11. **Verificación de donadores:** ¿la verificación la hace RS dentro de la plataforma o fuera de ella, y la plataforma solo guarda el resultado?
>12. ¿RS espera los tres módulos de la plataforma (portafolio, banco de proyectos, tablero financiero) en esta entrega o solo el recorrido de donación?
13. ¿Qué lugar tiene el diagnóstico inicial en el flujo y quién lo realiza?
14. ¿Las cifras de impacto de la presentación (196 estrategias, 9.220 beneficios, 1.411 voluntarios, 20.159 kg, 1.905 árboles) se muestran en la plataforma y quién las mantiene actualizadas?
15. ¿La lista de líneas temáticas y ODS es fija o configurable? Se sugiere configurable, ver RF-06.
16. El mensaje de autonomía de la presentación contrasta con RS como aprobador: ¿qué acciones pueden pasar al grupo sin aprobación de RS?
17. La presentación llama "Plataforma Digital RENOVA" a la plataforma y este SRS usa "Renova" para el programa: ¿se unifica el nombre?
18. **Cancelación en ejecución:** si una campaña en ejecución se cancela, ¿qué política de reembolso aplica a los fondos no liberados? **Resuelta en v0.4:** los fondos no liberados no se devuelven a los donadores. Pasan al Fondo de RS para financiar otras campañas, y los donadores son informados antes de aportar y al cancelarse la campaña (RF-49). Esto aplica también al vencer el plazo sin alcanzar la meta. Los fondos ya liberados a hitos aprobados no se afectan.
19. **Wallet del Fondo de RS (nueva en v0.4):** ¿el Fondo de RS vive en la wallet de RS o en una wallet dedicada? Por defecto: la wallet de RS (la resolutora del escrow), configurable con `RENOVA_WALLET_FONDO`.
20. **Quién inicia la donación en especie (nueva en v0.5):** el SRS anterior decía que el grupo registra el aporte. La propuesta de la sección 3.10 es que lo inicie un donador verificado y que el grupo confirme la recepción. ¿Se acepta, o el grupo también puede registrar lo que recibió de un tercero fuera de la plataforma?
21. **Ancla on-chain de la donación en especie:** **Decidido (19-dic-2026): se incluye en esta entrega** (issue #48). Solo se escribe un hash y una etiqueta (paso, fecha y hora UTC, código de municipio), lo que amplía RNF-01 como describe RF-55.

> **Nota (v0.4):** el tratamiento legal y tributario de retener donaciones no reembolsadas en el Fondo de RS debe confirmarse con la fundación. Este SRS no constituye asesoría legal.

---

## Historial de cambios

| Versión | Cambios |
|---|---|
| 0.1 | Borrador inicial. |
| 0.2 | Alineación con la presentación institucional (RF-43 a RF-48, sección 2.5, preguntas 12 a 17). |
| 0.3 | Decisiones del issue #27 (PR #35 de BAKEKI) y correcciones de revisión: estado Descartada, plazo fijado por RS, reembolso ejecutado por RS, ajuste de redondeo, coherencia de UC-02 y matriz. |
| 0.3.1 | RF-26 y definiciones alineadas con el código: la tasa COP/USD (ingresada por el administrador) se congela al aprobar la campaña, al crear el escrow, no al publicar; el plazo de financiación sigue fijándolo RS al publicar. |
| 0.4 | Evidencia rechazada definitivamente: RS puede cancelar la campaña, sin reemplazo de hitos ni disputa (pregunta 2 resuelta). Fondos no liberados: no se devuelven a donadores; pasan al Fondo de RS, con aviso previo y notificación (pregunta 18 resuelta; nueva pregunta 19). Nuevos RF-49 y RF-50, término Fondo de RS, UC-06, matriz y estado Cancelada actualizados. |
| 0.5 | Donaciones en especie con custodia: nueva sección 3.10 (RF-51 a RF-58), UC-07, definiciones, modelo de datos, matriz y fuera de alcance; RF-27 y RNF-01 actualizados; pregunta 9 con propuesta y nuevas preguntas 20 y 21 (a confirmar). Todo marcado como propuesto. |
| 0.6 | La meta se define como personas o unidades beneficiadas; nuevo término «Monto a recaudar» (pregunta 1 resuelta). |

*Fin del documento.*
