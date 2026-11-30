# Taller 2 — Cashback con Tokens SPL y Token Extensions

Variante del caso **camping-pesca** en la rama `taller-2-cashback`, creada desde `main` e independiente de los demás talleres. No depende del agente ni de Core/cNFT/Blinks.

Mapeo del taller: `Camping` → **Registro**, `Parcela` → **Cliente**, `Reserva` → **Venta**, `crear_reserva` → `registrar_venta`, `cancelar_reserva` → **devolución**. La spec pide módulos dentro de `frontend/src/`; por eso el código vive en `src/solana/` y `src/components/`, y esta carpeta solo contiene la documentación del taller.

## Instalación

Desde `frontend/`:

```bash
npm install
npm run verificar
npm run dev
```

Dependencias añadidas:

```bash
npm install @solana/spl-token@^0.4.15 @solana/spl-token-metadata@^0.1.6
```

## Archivos

- Nuevos: `src/solana/cashback.ts` (instrucciones puras Token-2022, conversiones y regla de recompensa), `src/solana/lealtad.ts` (configuración, lectura de saldos, composición y envío con firma), `src/components/Cashback.tsx` (crear token, seleccionar tokens por noche, consultar saldos) y este README.
- Modificados: `src/components/Registro.tsx` (campo de recompensa opcional y ramas con cashback en reservar/cancelar) y `src/App.tsx` (botón y vista **Cashback**). `src/solana/acciones.ts` conserva el flujo original.

## Variables y claves

- `VITE_SOLANA_RPC_URL` en `frontend/.env`: endpoint de Devnet. Si no está definida, `src/solana/conexion.ts:15` usa `https://api.devnet.solana.com`. No se leyó ni mostró ningún archivo `.env*`.
- No se usa ninguna clave privada ni frase semilla. El keypair del mint se genera en memoria, firma solo la creación del token y no se guarda.
- La wallet conectada es la autoridad del registro, del mint, de la ATA de reserva y del delegado permanente; en la práctica `pescador = admin = wallet conectada`.

## Regla de recompensa (sección 3.9)

`cashback = noches × tokens por noche`, con `tokens por noche = 5` por defecto y configurable en la vista **Cashback**. No existe un campo `monto` en `Reserva`, así que no se usa porcentaje.

- 2 decimales: 1 token = 100 unidades base (`src/solana/cashback.ts`).
- TODO el cálculo es `bigint`: `BigInt(noches) * tokensABase(tokensPorNoche)`; los decimales sobrantes de la configuración se truncan hacia abajo.
- Si el resultado es `0`, la app rechaza la operación antes de enviarla.
- Ejemplo con la configuración inicial: 5 noches × 5 tokens/noche = 25 tokens = 2500 unidades base.

## Autoridades y cuentas Token-2022

| Cuenta o rol | Configuración | Alcance real |
| --- | --- | --- |
| Mint | Token-2022, keypair nuevo por emisión | Identifica el token; guarda suministro, decimales y autoridades. No guarda saldos individuales. |
| Mint authority | Wallet conectada | Puede emitir más unidades: la reserva inicial de 1.000.000 no es un suministro máximo. |
| Freeze authority | `null` | No se configura; no implica que desaparezcan las demás autoridades. |
| Metadata | `MetadataPointer` → el propio mint, `TokenMetadata` con nombre/símbolo y `uri` vacío | `updateAuthority` es la wallet conectada. |
| ATA de reserva | Derivada de `(mint, wallet del negocio)` con `TOKEN_2022_PROGRAM_ID` | Guarda los 1.000.000 tokens iniciales (100.000.000 unidades base). Su owner es la wallet, que autoriza las transferencias de salida. |
| Permanent delegate | Wallet conectada | Puede mover o quemar tokens de **cualquier** token account de este mint, sin verificar que exista una devolución; el titular no puede revocarlo. Se usa para recuperar el cashback sin firma del beneficiario. |
| ATA del beneficiario | Derivada de `(mint, wallet del beneficiario)` | El beneficiario no firma para recibir; en una devolución sus tokens se mueven con la autoridad de delegado permanente. |
| `pescador` | Firmante de `crear_reserva` y `cancelar_reserva` | `CancelarReserva` exige `has_one = pescador` sobre la cuenta `Reserva` (`programa/src/lib.rs:200-210`); otro firmante recibe `NoAutorizado` (6006). El programa **no** valida al admin del camping en esa instrucción. |

Evidencia de esta autoridad: la captura `evidencias/07-phantom-devolucion.png` muestra la advertencia de Phantom sobre el delegado permanente. Confirma que el negocio puede mover tokens de la ATA del beneficiario sin su permiso; la extensión no verifica que exista una devolución.

Todas las funciones de tokens usan `TOKEN_2022_PROGRAM_ID`: mezclarlo con el programa clásico cambiaría las ATAs y haría incompatibles las instrucciones.

## Qué valida la red y qué calcula la app

| Red / programa | Frontend (`src/solana/lealtad.ts`) |
| --- | --- |
| PDAs y semillas de camping/parcela/reserva; firmante `pescador`; `noches >= 1`; `cantidad_personas <= capacidad`; `reservas_activas` sin underflow; cierre de la cuenta Reserva. | Lee `noches` de la cuenta Reserva **antes** de cancelar, con `fetchMaybeReserva` (`clients/js/src/generated/accounts/reserva.ts:60`). |
| Token-2022: extensiones del mint, decimales en `TransferChecked`, autoridad de la ATA de reserva, delegado permanente en la recuperación, existencia/renta de la ATA creada de forma idempotente. | Calcula `noches × tokensPorNoche` en unidades base, rechaza cero, verifica saldo de reserva, calcula `min(calculado, saldo del beneficiario)` y compone las instrucciones. |
| Atomicidad: si una instrucción falla, se revierten los cambios de las que viajan en esa transacción; la comisión puede cobrarse igual. | Lee mint y tokens por noche de `localStorage` bajo `cashback:<wallet>` y pide la wallet del beneficiario en el formulario. El programa **no exige** cashback en toda reserva. |

## Transacciones

1. **Crear token y reserva** (`src/solana/cashback.ts`): `createAccount` del mint, `MetadataPointer`, `PermanentDelegate`, initialize mint con 2 decimales y sin freeze, metadata embebida, ATA idempotente de la reserva y `mintToChecked`. Firman la wallet y el keypair del mint (una sola aprobación visible en la wallet).
2. **Reserva con cashback**: `crear_reserva` + creación idempotente de la ATA del beneficiario + `TransferChecked` desde la reserva. Una sola firma: la wallet conectada como `pescador` y owner de la ATA de reserva.
3. **Devolución con recuperación**: `cancelar_reserva` + `TransferChecked` desde la ATA del beneficiario hacia la reserva, autorizado por el delegado permanente. Si el saldo del beneficiario es cero, solo se envía la cancelación. El beneficiario no firma.

## Tamaño serializado sin firmar

Medición preliminar sin firmar con `tx.serialize({ verifySignatures: false }).length` sobre las 3 instrucciones de la reserva con cashback: **531 bytes** (límite `1232 bytes`). La transacción real de esa reserva midió **518 bytes** según Explorer (`4aywvxBa…`).

La medición preliminar usó PDAs y direcciones reales leídas de Devnet — camping `HQueE7eetmJPb8dgvZzA3F7pGbxPwRYXfEScCbKhu38W`, parcela 5 `6dfQutnc5yfen4JKdxDbvLG7s8SKuMWu4VVxyBEPWjD1`, reserva #3 `CMocFswzyCB95KWwo7cY8N4fSCqJ5Gb2YDnNhF9sjPUK`, fee payer `G7nY…A3HK` — y un mint/beneficiario generados localmente (`5WLK…Db2`, `63xK…YZ`).

## Estado actual de Devnet (consultado por RPC)

Genesis `EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG`; programa `EVCkpvMZhRSFcKTFBdUnBvf4exj88dPopsGawfY7sPXD` ejecutable; admin de pruebas `G7nYQUQPyMFJv5m5bg7nvZ9XpZanvqM5p4S1TmpWA3HK` con ~14,6 SOL. Camping `HQue…38W`, nombre `Camping Lago Azul`, 5 parcelas (la 3 no existe).

| Parcela | Capacidad | Activas | Total reservas | Próxima reserva |
| --- | --- | --- | --- | --- |
| 1 · Muelle Norte | 4 | 3 | 5 | #6 |
| 2 · Muelle Sur | 4 | 2 | 4 | #5 |
| 4 · Muelle Rojo | 8 | 3 | 4 | #5 |
| 5 · Muelle ABC | 6 | 3 | 4 | #5 |

## Casos de prueba en Devnet

Ejecutados con la wallet del negocio; el beneficiario `2N6o5keLeqfop65rWEEroLS7ZDX9vqh9MkLEr5e8aEFf` es una dirección distinta de la del negocio, como exige la app.

1. **Crear token y reserva**: mint `5kpMtCUJTAXbm89FPbJocL8jsRHUDTEw2dky1EPHRxju`, 2 decimales, 1.000.000 tokens y las extensiones previstas; tx `4J1po3yk…`.
2. **Reserva con cashback**: parcela 5, 2 personas, 5 noches, con beneficiario → reserva #3 y 25 tokens entregados en la misma tx (`4aywvxBa…`); la parcela pasó a 3 activas / 3 total.
3. **Rechazo**: parcela 2 con 5 personas. Phantom detuvo la operación en la **simulación** («Esta transacción se revirtió durante la simulación»); se canceló y no se envió ninguna transacción. La parcela 2 siguió en 2 activas / 4 total. **No fue un error procesado por la red**.
4. **Reserva sin cashback**: parcela 5, 1 persona, 1 noche, campo vacío → tx `2W1kXhMi…`, sin transferencia de tokens; la parcela quedó en 3 activas / 4 total.
5. **Devolución con recuperación**: cancelar la reserva #3 (5 noches) con ese beneficiario → tx `57mTTU7m…`; la app mostró «Cashback recuperado: 25 tokens (5 noches)». Saldos actuales por RPC: beneficiario `0` tokens, reserva `1.000.000` tokens.

## Evidencias

| Evidencia | Estado |
| --- | --- |
| `npm run typecheck` | Ejecutado sin errores. |
| `npm test` | 7/8 OK. Falla preexistente `contrato IDL camping_pesca valido`: la prueba espera `CampFish111111…` y el IDL del despliegue es `EVCkpvMZ…PXD`. No se modificó la prueba ni el cliente generado. |
| `npm run build` | Ejecutado OK; solo aviso de tamaño de bundle. |
| Mint Token-2022 | Ejecutado: `5kpMtCUJTAXbm89FPbJocL8jsRHUDTEw2dky1EPHRxju`; 2 decimales, suministro `1.000.000`, mint authority `G7nYQUQPyMFJv5m5bg7nvZ9XpZanvqM5p4S1TmpWA3HK`, extensiones `permanentDelegate`, `metadataPointer` y `tokenMetadata` según Explorer; sin freeze authority. |
| Creación del token y emisión inicial | Ejecutada: tx [4J1po3yk…](https://explorer.solana.com/tx/4J1po3yk1hw9fUbnDE5EPQhnfuvcPtdqdtf6F1iC8zodhruMUGZ5z7T5jnXYtP19Zx2E9Yi1inNimD8ZehCdPCwt?cluster=devnet). Instrucciones: Create Account, Initialize Metadata Pointer, Initialize Permanent Delegate, Initialize Mint, Initialize Token Metadata, ATA idempotente y Mint To Checked. |
| Reserva con cashback | Ejecutada: parcela 5, 2 personas, 5 noches, beneficiario `2N6o5keLeqfop65rWEEroLS7ZDX9vqh9MkLEr5e8aEFf`; tx [4aywvxBa…](https://explorer.solana.com/tx/4aywvxBaigp1gLbLoTtUC3pCZsgRZsRtCAEtCQ2KXoXMNYaYpvvBKZT65vGsBpwHg5vaMPaqaGeksxbrytqiCQST?cluster=devnet): Crear Reserva + ATA idempotente + Transfer Checked, `518 bytes` según Explorer (la medición preliminar sin firmar había dado `531`). Reserva #3; Phantom mostró `-25 CBK` y `-0.002586 SOL` (incluye la renta de la reserva y la creación de la ATA del beneficiario, a cargo del negocio). La parcela 5 pasó a `3` activas / `3` total. |
| Consulta de saldo | Ejecutada sin firma: en ese momento reserva `999.975` tokens y beneficiario `25` tokens. |
| Reserva sin cashback | Ejecutada: parcela 5, 1 persona, 1 noche, campo de recompensa vacío; tx [2W1kXhMi…](https://explorer.solana.com/tx/2W1kXhMi1kTg2r9cGLiWc671otQf7W4cbsTAuwPSXRXGvNhT4f91YURsWi6iirEJ9sZrLWLDv4x2YQ7bYoCjecyh?cluster=devnet). Sin transferencia de tokens; la parcela 5 quedó en `3` activas / `4` total. |
| Rechazo en simulación | Ejecutado: parcela 2 con 5 personas. Phantom detuvo la operación en la SIMULACIÓN («Esta transacción se revirtió durante la simulación»); se canceló y no se envió ninguna transacción. La parcela 2 siguió en `2` activas / `4` total. |
| Rechazo procesado por la red | **No ejecutado**: el único rechazo observado fue en simulación, sin tx enviada. |
| Devolución con recuperación | Ejecutada: cancelar la reserva #3 de la parcela 5 con ese beneficiario; tx [57mTTU7m…](https://explorer.solana.com/tx/57mTTU7mz5cZkd82YaxpfjiwryfmxXHfWcQuPGNN4Bt1HHVrCjkV45HBSXkoWm13sM4uRRoKPRYqu85wiXpDjBbw?cluster=devnet): Cancelar Reserva + Transfer Checked, `376 bytes` según Explorer. La app mostró «Cashback recuperado: 25 tokens (5 noches)»; Phantom mostró `+25 CBK` y `+0.001072 SOL` (renta de la reserva cerrada). Después, saldo actual por RPC: beneficiario `0` tokens, reserva `1.000.000` tokens. |
| Capturas | Ejecutadas: `frontend/taller-2-cashback/evidencias/01-token-creado`, `02-phantom-reserva-cashback`, `03-reserva-confirmada`, `04-saldo-25`, `05-rechazo-simulacion`, `06-sin-cashback`, `07-phantom-devolucion` (advertencia de Phantom sobre el delegado permanente), `08-devolucion-confirmada`, `09-saldo-despues`. |
| Estado de Devnet por RPC | Ejecutado: genesis, programa, mint, ATAs, camping, parcelas y reservas indicados arriba; las cuatro transacciones listadas están confirmadas sin `err`. |
| Tamaño de tx sin firmar | Ejecutado: 531 bytes preliminares, con mint/beneficiario locales (ver detalle arriba); la tx real con cashback midió 518 bytes según Explorer. |
| LiteSVM, pruebas extra y comparaciones de costo | **No ejecutado**. |

## Alcance recortado y limitaciones

- Por tiempo no se hicieron pruebas LiteSVM, variantes extra de rechazo (reserva insuficiente, cashback cero, cambio de porcentaje), comparaciones de costo con otros talleres ni pruebas automatizadas nuevas.
- No se conserva un comprobante del cashback por reserva: la devolución usa el mint y los tokens por noche configurados en ese momento, y la wallet que se escriba en el formulario. Si cambia la configuración o el beneficiario ya gastó tokens, la recuperación puede ser distinta del cashback original (`min(calculado, saldo)`).
- La configuración vive en `localStorage` por wallet: cambiar de navegador o borrarlo no elimina el mint ni los saldos en Devnet, pero sí pierde la selección local; no separa negocios ni redes dentro de la misma wallet.
- La opción «usar un token que ya creaste» no valida decimales, extensiones ni autoridades: conviene usar solo el token creado en esta práctica.
- El token es de práctica: no representa un reembolso de SOL ni otro activo, y no implementa canje ni valor monetario garantizado. La reserva inicial no limita el suministro porque se conserva la mint authority.
- No se tocó `programa/`, `frontend/clients/js/src/generated/` ni `.env*`.
