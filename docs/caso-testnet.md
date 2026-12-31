# Caso completo en testnet

Recorrido del paso 2.1 de `plan-mejora.md`. Wallets: admin/RS `GATM…`, grupo `GA65…`, donadores `GCSX…` y `GDGV…` (Pollar).
Campaña prevista: 200.000 COP (50 USDC a 4.000), hitos de 80.000, 60.000 y 60.000 COP.

| Etapa | Estado | Transacciones |
|---|---|---|
| 1. Habilitar al grupo y emitir su sello | Hecho (30-dic) | Configurar emisor `ee7d143d11e3711b3245cff5d6280d153b56c1ec3f2b26ee110d9c0fd7490853`; emitir sello `177d8be16094617d1f71930caca018cef98523fd004360d22a965e0056e7b2aa` |
| 2. Crear la campaña, su escrow y publicarla | Hecho (30-dic), publicada | Desplegar escrow `33f2e93db43a2932bb8666e4f0dc48b8e06417b66436a35a5dacecfb80f79739`; contrato `CBI5I5B6L2NBZ5OIO4IKXTWNVWORK5M55VPC2DCAXX2G5SUO5GJYO5F3` |
| 3. Aportes hasta completar la meta | Hecho (30-dic): 50 de 50 USDC | 10 USDC desde Pollar (`GDGV…`) `2e4ddf1b67e8c38a08ea37a0d4e2d198a18f008553aae899abe2819616c4ef1e`; 40 USDC desde `GCSX…` `f20369a87e3c17abf029fdba9d9257e89b83f0ac1a2f2dfc923b102ced965ef9` |
| 4. Evidencias, completado y liberación por hito | Hecho (30-dic): 3 de 3 liberados; campaña completada | Hito 1 (20 USDC, el grupo recibió 19,94): liberación `237515b1044816a17de95fe992a4913adcc9d75bd299c6942d615e4c8a750e0a`. Hito 2 (15 USDC): `3ff2569691c4b71bc53c031c16754657f9c04d6997ef295536346b154ea4c071`. Hito 3 (15 USDC): `af8efd893995e9023fcf0993beaf0500c46464dd32048be870f90fd0b39d823d`. En total el grupo recibió 49,85 USDC (50 menos 0,3 %) |
| 5. Auditar en la red | Hecho (30-dic): todo coincide (6 de 6) | 2 aportes, 3 liberaciones y saldo del escrow en 0 |

## Firmas de cada hito

| Hito | Completado (grupo) | Aprobación (RS) | Liberación (RS) |
|---|---|---|---|
| 1 | `a1e0b2450c86ea3e208c55f354138c6fd583cb69b46b6973d2b31c018262e5ad` | `1ea3cf6d5fe84f8ce41fc97b3042fe9c218111e67fee3c84f02a819a7ff8cdbb` | `237515b1044816a17de95fe992a4913adcc9d75bd299c6942d615e4c8a750e0a` |
| 2 | `760cd69d37e5abc1c6c854316be641abb0c7eefa139056ff998006b560353a10` | `25d8e5f716f94cb07ad08a97bba92120efed5a03948b53d9f8c01c32a301fd6c` | `3ff2569691c4b71bc53c031c16754657f9c04d6997ef295536346b154ea4c071` |
| 3 | `cc850643d55cbf300a7d584e037725edf4226c4a36e8565795cd2d556a535326` | `be00d92a50fa41a25726e7cf3e47e1f9d2ce1ea646e315d2622ca6f04ae88139` | `af8efd893995e9023fcf0993beaf0500c46464dd32048be870f90fd0b39d823d` |

Forma observada de la aprobación: `approve_milestone(índice, aprobador)`.

Campaña `1947f3af-ccd9-420e-b0f6-eccb9a3333c1`, contrato `CBI5I5B6L2NBZ5OIO4IKXTWNVWORK5M55VPC2DCAXX2G5SUO5GJYO5F3` (testnet). Se verifica en el [explorador](https://stellar.expert/explorer/testnet/contract/CBI5I5B6L2NBZ5OIO4IKXTWNVWORK5M55VPC2DCAXX2G5SUO5GJYO5F3).

Los datos de la campaña viven en la base de datos local de Docker; las transacciones, en testnet.
