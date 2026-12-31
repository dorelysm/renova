# Integración Trustless Work (testnet)

Fuentes oficiales: [REST intro](https://docs.trustlesswork.com/trustless-work/api-rest/introduction.md), [Multi Release](https://docs.trustlesswork.com/trustless-work/api-rest/deploy-1.md), [Send Transaction](https://docs.trustlesswork.com/trustless-work/api-rest/helpers/send-transaction.md), [Testnet Tokens](https://docs.trustlesswork.com/trustless-work/introduction/stellar-and-soroban-the-backbone-of-trustless-work/testnet-tokens.md), [Request API Key](https://docs.trustlesswork.com/trustless-work/introduction/developer-resources/request-api-key.md) y el OpenAPI público `https://dev.api.trustlesswork.com/docs-json` (Swagger en `/docs`), que prevalece sobre las páginas cuando difieren.

## Base y autenticación
- Testnet: `https://dev.api.trustlesswork.com` (mainnet: `https://api.trustlesswork.com`).
- Header `x-api-key: <clave>` en todas las llamadas (OpenAPI `securitySchemes`). Límite: 50 peticiones / 60 s por cliente.
- Las operaciones de escritura devuelven `{ status: "SUCCESS", unsignedTransaction }` (HTTP 201). La wallet del rol firma; luego se envía el XDR firmado.

## Endpoints (multi-release)
| Acción | Método y ruta | Cuerpo |
|---|---|---|
| Desplegar | `POST /deployer/multi-release` | `signer, engagementId, title, description, roles{approver, serviceProvider, platformAddress, releaseSigner, disputeResolver}, platformFee, milestones[{description, amount, receiver}], trustline{address, symbol}` |
| Fondear | `POST /escrow/multi-release/fund-escrow` | `contractId, signer, amount` (number) |
| Estado de hito (evidencia) | `POST /escrow/multi-release/change-milestone-status` | `contractId, milestoneIndex (string), newEvidence, newStatus, serviceProvider` |
| Aprobar hito | `POST /escrow/multi-release/approve-milestone` | `contractId, milestoneIndex, approver` |
| Liberar hito | `POST /escrow/multi-release/release-milestone-funds` | `contractId, milestoneIndex, releaseSigner` |
| Enviar firmada | `POST /helper/send-transaction` | `{ signedXdr }` |
| Consultar | `GET /helper/get-escrow-by-contract-ids?contractIds[]=...&validateOnChain=true` | devuelve lista con `milestones[].flags{approved,released,disputed,resolved}`, `balance` |

Respuesta de `send-transaction` (200): `{ status, message, contractId?, escrow? }`. Tras el despliegue, el `contractId` (C...) sale de aquí (verificado en vivo, ver VERIFICADO).

## Roles en nuestro diseño
| Campo | Wallet |
|---|---|
| `signer` (deploy) | RS |
| `roles.approver`, `releaseSigner`, `disputeResolver`, `platformAddress` | RS |
| `roles.serviceProvider` y `milestones[].receiver` | wallet del grupo |
| `signer` de `fund-escrow` | cada donante (RS o externo) |
| `serviceProvider` de `change-milestone-status` | wallet del grupo (la API rechaza a otro) |

Un hito = un elemento de `milestones` con su `amount`; `milestoneIndex` es la posición (base 0, verificado).

## Varios donantes
La página de tipos dice que multi-release se fondea "upfront or in parts", y el estado "Partially Funded" existe ([Funding Phase](https://docs.trustlesswork.com/trustless-work/introduction/technology-overview/escrow-lifecycle/funding-phase.md)): cualquier wallet con trustline puede depositar. No hay fondeo por hito: el saldo (`balance`) es un único fondo del contrato.

## USDC testnet
- Código `USDC`, emisor `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`. En el deploy se usa `trustline: { address: <emisor>, symbol: "USDC" }` (como el ejemplo del OpenAPI).
- Cada wallet (RS, grupo, donantes) necesita trustline USDC (sube la reserva mínima 0,5 XLM). XLM de prueba: Stellar Lab (friendbot). USDC de prueba: añadir trustline y pedir en `faucet.circle.com` (red Stellar).

## Cuidados
- Tasa fija: monto USDC = COP / 4000 (`copToUsdc`, 7 decimales).
- Montos de hito en USDC suman el objetivo; sobrefondeo permitido por el modelo de estados.
- Protocolo: 0,3 %. En testnet también se descontó (liberación del 21-dic: de 1 USDC, el grupo recibió 0,997).
- Máximo 50 hitos. Errores 500 devuelven texto de causa (rol equivocado, hito ya liberado, etc.).
- Las páginas docs y el OpenAPI difieren (roles/trustline como arreglo vs objeto, `plataformAddress`); usamos objeto y `platformAddress`, como el ejemplo del OpenAPI.

## VERIFICADO (experimento en vivo, testnet, 2026-12-19; `scripts/experimento-trustless.mjs`)
Cuentas desechables con Friendbot y trustline USDC; la API dev respondió con la llave real (no se registra).
1. **Deploy**: `POST /deployer/multi-release` responde 201 `{status:"SUCCESS", unsignedTransaction}` (XDR de 1 operación `invokeHostFunction`, fuente = `signer`). Tras firmar con `signer` y enviar a `/helper/send-transaction`: 201 `{status, message, contractId:"C...", escrow:{...}}`. El `contractId` sale **de la respuesta de send-transaction** (campo `contractId`). El `escrow` incluye `milestones[].flags`, `platformFee`, `trustline.address` (contrato SAC de USDC, `C...`) y `receiverMemo`.
2. **platformFee 0 es aceptado** (se lee de vuelta `platformFee:0`).
3. **Unidad de `amount`**: USDC enteros/decimales, no stroops. Con hitos 10/20/30 se lee `amount` 10/20/30 en `get-escrow-by-contract-ids`.
4. **`milestoneIndex` base 0**: "0" y "2" válidos con 3 hitos; "3" -> 400 `Invalid milestone index`.
5. **Consulta**: el parámetro es un arreglo, hay que usar `contractIds[]=<id>` (con `contractIds=<id>` responde 400 "contractIds should not be empty"). Respuesta 200: lista con `contractId`, `contractBaseId`, `milestones[]` (`amount`, `status`, `evidence`, `flags`, `receiver`), `balance` (0 al inicio), `roles`, `trustline{address(emisor), contractId, symbol}`, `isActive`. Tarda unos segundos en indexar tras el deploy.
6. **`newStatus`**: `"Completed"` aceptado por `change-milestone-status` (firma el `serviceProvider`); el hito queda `status:"Completed"`. `approve-milestone` firmado por el approver deja `flags.approved:true`.
7. **Release exige antes**: hito `Completed` (si no: 400 "The milestone must be completed to release funds"); después, con saldo 0: 400 "The escrow balance must be equal to the amount of earnings defined for the escrow".
8. **fund-escrow sin USDC**: no construye XDR; 400 `{message:"The signer has insufficient funds to fund the escrow."}`.
9. Los errores de validación son 400 `{statusCode, message, details?, timestamp, path}` (no 500 como dice el OpenAPI); el cliente ya lee `message`.

Del OpenAPI (`docs-json`): `fund-escrow` solo describe `amount` ("Amount to transfer to the escrow contract") y errores "Amount cannot be equal to or less than zero"; no restringe signers, pero tampoco dice "en partes". `release-milestone-funds` lista el error "The escrow balance must be equal to the amount of earnings defined for the escrow" sin más detalle.

## NO VERIFICADO (requiere USDC de prueba; faucet.circle.com exige captcha)
1. **Liberación con fondeo parcial**: el texto del error ("balance must be equal to the amount of earnings defined") sugiere que el saldo debe igualar la suma de hitos (o el monto liberado); no se pudo probar con saldo > 0. Riesgo: si exige igualdad total, no se puede liberar un hito hasta fondear todo. Probar fondeando 10, 30 y 60 y liberando el hito 0.
2. **Varios fondeos de distintos signers** en un mismo escrow: sin evidencia (el fondeo falla sin USDC).
3. Forma del XDR de `fund-escrow` (observada en testnet): `fund_escrow(address del aportante, datos del escrow, i128 en stroops)`; Horizon muestra la transferencia en `asset_balance_changes`. Pendiente: confirmación de `balance` tras fondear.
4. TTL de contratos (`extend-ttl` existe).
5. Si `amount` de `fund-escrow` usa la misma unidad que los hitos (se asume que sí).

**Acción para el código**: `src/lib/trustless/client.ts` `getEscrow` usa `contractIds=` y debe usar `contractIds[]=` (hoy devolvería 400).

## Qué debe hacer el usuario
1. Conectar la wallet RS (`GAG76Z...I5IO`) en `dapp.trustlesswork.com`, completar perfil (nombre, correo, caso de uso) y en Settings > API Keys > Testnet pulsar "Request API Key". Se muestra una sola vez: copiarla.
2. Poner en Railway/`.env`: `TRUSTLESS_API_URL=https://dev.api.trustlesswork.com` y `TRUSTLESS_API_KEY=<clave>`.
3. Fondear con XLM de prueba y añadir trustline USDC (emisor arriba) en las wallets de RS, del grupo y de donantes; pedir USDC en `faucet.circle.com`.

## Cancelación (verificado en testnet)
Experimento del 2026-12-31 con `scripts/experimento-cancelacion.mjs` (API dev, cuentas y token clásico desechables `RNVT` con su SAC). Las operaciones que funcionaron se enviaron y se comprobaron con saldos reales y movimientos en Horizon. Los "rechazado" son 400 de la API al construir el XDR (no se envió nada).

Contratos de prueba: control de `release` `CC5K6LVMEQGUHONMHRFAGCOXXK7DT3QZ5YJY73GY26U3T4PXZTXKQGVR`; disputa con roles actuales `CBXRXHNVWHLVSUZIJPTCCU5SOZ34CIMMPLBV55HMODSLWG5NQ242VGEN`; plataforma aparte `CBI5XUZ6VFEI35KHE2RITRHUSP7DGU5IRPXQG3ZJHDRB4UOXUA7RQZE7`; fondeo parcial `CDN6ENJLXC5YTKHO63MQXZSWAKSCPPMZIB5FKSOL25GE3YNTUPBZGLSN` y `CA7XZHBC5PLL54T2AZCHUWCSY2NK3NVXKYYKAEAO64E2DWXFK3TPKB3U`; hitos mixtos `CCRUOGPLZYP2IOPSZXHMN7ICBOXXM3KE63B3242RQROPPUODW2IQ5FJP`; sumas `CBAHM4NWS5C2BEMW3HUQKUCE6R6W7U35JQ6KLSURTWMUH6H7FDQQZIDG`; fondeo y `withdraw` `CBD3K6DJBMGQ6YSISASJV5SRXRCE2B7JUPHXX4ZAKQ2RL5FWDPEZ2CQZ`.

**Condiciones de la prueba (limitan lo que demuestra)**
- El deploy exige trustline USDC en las wallets de rol aunque el escrow use otro token; bastó con añadir la del USDC oficial, sin saldo.
- La comisión del protocolo va a `GA6KH5VWPCHBOEF63X57SPX6T4H366YFFKKGCVDBTXT2N7JVL6PJCK7G`, que no tiene trustline de `RNVT`: con montos normales `release` y `resolve` fallan con "Escrow not found" (`withdraw` usa la misma cuenta, no se probó a ese tamaño). Es el error #13 del SAC (falta trustline, visto en los eventos de una simulación), que la API lee como el #13 del contrato, `EscrowNotFound`. Por eso se usaron montos un millón de veces menores (10 = 0,00001), con comisión 0. **La comisión no se verificó con envíos**, solo simulada (abajo); después se confirmó en `resolve` con USDC (ver "Probado en la aplicación").

**Resultados** (RS = todos los roles de control; grupo = `serviceProvider` y `receiver`)
| Caso | Resultado |
|---|---|
| RS abre disputa | Rechazado: "The dispute resolver cannot be the one to raise a dispute" |
| Wallet sin rol abre disputa | Rechazado |
| Grupo abre disputa, RS resuelve 100 % a RS | Funciona. **Con los roles actuales, RS no puede cancelar un hito sin la firma del grupo** |
| `platformAddress` = wallet aparte | Esa wallet abre la disputa y RS resuelve a RS: **no hace falta el grupo** |
| RS resuelve 100 % a una wallet sin rol | Funciona. Solo el `disputeResolver` puede resolver |
| Hito liberado | No se puede disputar |
| Hito aprobado sin liberar | El grupo puede disputarlo; en disputa ya no se puede liberar; RS resuelve |
| Hito pendiente | Se disputa y resuelve igual; resolver sin disputa: "Milestone not in dispute" |
| Fondeo parcial, saldo menor que el hito | `release` rechazado ("balance must be equal..."); resolver el monto completo: "Insufficient funds"; resolver hasta el saldo funciona y deja el hito `resolved` |
| Saldo 1,5 hitos (3 hitos iguales) | `release` del primero **funciona** (no exige el total); el segundo se resuelve por lo que queda |
| Hito sin saldo | Se puede disputar, pero no resolver (0, lista vacía o más que el saldo se rechazan). Queda abierto y bloquea `withdraw` mientras no se fondee. Inferido (secuencia no probada): disputar todos los abiertos y dar a cada uno algo antes de agotar el saldo |
| Suma de `distributions` | Igual o menor que el monto del hito (también con dos destinatarios); mayor se rechaza. Lo no repartido queda en el contrato |
| `fund-escrow` tras disputa, resolución o `withdraw` | Funcionó en todos los intentos; varios signers suman al mismo saldo |
| `withdraw-remaining-funds` | Solo con **todos** los hitos liberados o resueltos, solo el `disputeResolver`, a cualquier wallet, parcial o total, repetible; más que el saldo se rechaza |

**Cuerpos que funcionaron** (`amount` en unidades del token, número)
- `dispute-milestone`: `{ contractId, milestoneIndex: "0", signer }`
- `resolve-milestone-dispute`: `{ contractId, disputeResolver, milestoneIndex: "0", distributions: [{ address, amount }] }`
- `withdraw-remaining-funds`: `{ contractId, disputeResolver, distributions: [{ address, amount }] }`

**XDR sin firmar** (una invocación al contrato del escrow; fuente = quien firma; montos `i128` en stroops)
- `fund_escrow(signer: address, expected_escrow: map, amount: i128)`
- `dispute_milestone(milestone_index: u32, signer: address)`
- `release_milestone_funds(release_signer: address, trustless_work_address: address, milestone_index: u32)`
- `resolve_milestone_dispute(dispute_resolver: address, milestone_index: u32, trustless_work_address: address, distributions: map<address, i128>)`
- `withdraw_remaining_funds(dispute_resolver: address, trustless_work_address: address, distributions: map<address, i128>)`

Esto resuelve los puntos 1, 2, 3 y 5 de "NO VERIFICADO" (liberación parcial, varios signers, XDR y `balance` de `fund-escrow`, unidad de `amount`).

**Simulado, no enviado** (`simulateTransaction` sobre los contratos de prueba)
- `resolve` con montos normales, poniendo como `trustless_work_address` una wallet con trustline: la suma declarada es **bruta** y el 0,3 % se descuenta **a cada destino** (6 + 4: llegan 5,982 y 3,988; comisión 0,03). 9,97 de 10 se trata igual: llega 9,94009.
- `dispute_milestone` firmado por RS: el propio contrato lo rechaza (`DisputeResolverCannotDisputeTheMilestone`), no solo la API.

**Probado en la aplicación (31-dic), con wallets reales y USDC de testnet**
- Campaña cancelada tras una donación de 5 USDC: el grupo firmó la disputa y RS la resolución. Tx `c838dca544bc9993562da81a2e5f9b713774d1d55447d4e319f046911d106562`: 4,985 USDC al fondo y 0,015 (0,3 %) de comisión. La auditoría pública en la red coincidió 3 de 3.
- Así, en `resolve` la comisión sale de lo que recibe el destino, como se había simulado (el OpenAPI dice "post-fees").

**Sin verificar**
- Comisión en `withdraw` (ni simulada).
- Un traslado con más de un hito con USDC, y los demás casos de la tabla con USDC oficial y montos con comisión.
- Si `approver` o `releaseSigner` en wallets distintas de RS pueden abrir disputas.
