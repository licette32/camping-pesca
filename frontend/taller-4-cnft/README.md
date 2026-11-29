# Taller 4 — Reconocimientos con cNFTs (Bubblegum V2)

Variante independiente de `camping-pesca` para la rama `taller-4-cnft`. No depende del Blink del Taller 5 ni del código del Taller 3: toma el mismo caso de uso, pero emite reconocimientos comprimidos con Metaplex Bubblegum V2.

## Instalación

Desde `frontend/`:

```bash
npm install
npm run verificar
npm run dev
```

Las dependencias añadidas son:

```bash
npm install @metaplex-foundation/mpl-bubblegum@^5.1.0 @metaplex-foundation/mpl-core@^1.10.0 @metaplex-foundation/digital-asset-standard-api@^2.0.0 @metaplex-foundation/umi@^1.5.1 @metaplex-foundation/umi-bundle-defaults@^1.5.1 @metaplex-foundation/umi-web3js-adapters@^1.5.1
```

## Variables

- `VITE_SOLANA_RPC_URL` en `frontend/.env`: endpoint de Devnet con soporte DAS (por ejemplo, Helius).
- La variable fue comprobada como presente sin mostrar su valor. El archivo `.env` no se creó ni se leyó durante la implementación.
- No se usa ninguna clave privada. El keypair del árbol es efímero, se agrega a la transacción de creación y no se guarda.
- El endpoint público `api.devnet.solana.com` sirve para operar, pero no responde las consultas DAS necesarias para **Emitidos**.

## Modelo del reconocimiento

| Taller 3 | Taller 4 (esta rama) |
| --- | --- |
| `Camping` | `Camping` (PDA del admin) |
| `Parcela` | `Cliente` (la parcela; su ID identifica al reconocido) |
| `Reserva` | `Venta` |
| `crear_reserva` | instrucción que incrementa el contador |
| `Parcela.reservas_activas` | contador observado |
| Asset de Core por hito | hoja cNFT en un árbol de Merkle |

- Hitos: `1`, `3` y `5` reservas activas.
- La app proyecta `reservasActivas + 1` antes de enviar y solo emite si el resultado es exactamente un hito.
- El nombre del cNFT codifica `hito` e `ID de parcela`: `Reconocimiento 3 reservas #4`.
- Duplicados: compara `camping PDA + ID de parcela + hito` en los nombres devueltos por DAS para la colección.
- La wallet conectada firma como `pescador`, paga y es la autoridad de la colección. La wallet del reconocimiento solo recibe el cNFT; no firma.
- El programa del camping valida capacidad, pertenencia de la parcela al camping y firmas/PDAs. **No valida nada sobre cNFTs**: la decisión de emitir es del frontend antes del envío.

## Árbol, colección, hoja y firma

- **Árbol**: almacenamiento comprimido compartido. Se crea una vez con profundidad `5`, buffer `8` y canopy `0`: `32` hojas, alrededor de `0.011 SOL` de renta estimada (Merkle + `TreeConfigV2`). Es público para que cualquier wallet de la demo pueda emitir; otra wallet puede consumir su capacidad.
- **Colección**: Core con el plugin `BubblegumV2`; agrupa los cNFTs de una wallet administradora. No es el árbol.
- **ID del cNFT**: es la hoja (`leaf`) y se obtiene de la transacción de mint con `parseLeafFromMintV2Transaction`; no es la dirección del árbol ni de la colección.
- **Firma**: identifica la transacción que contiene `crear_reserva` y, cuando corresponde, `mintV2`. Es la evidencia principal.
- **URI**: JSON público reutilizado del Taller 3: `https://raw.githubusercontent.com/licette32/camping-pesca/taller-3-core/frontend/public/reconocimientos/metadata.json`.
- Se consulta DAS solo al abrir la vista **cNFTs** y al pulsar **Actualizar**. No hay polling: si el índice todavía no muestra el cNFT, espera y vuelve a consultar sin repetir la reserva.

## Alcance implementado

- Vista **cNFTs** con configuración por wallet en `localStorage`: árbol, colección y URI.
- Creación de árbol público y de colección `BubblegumV2`.
- Validación del árbol: dirección, configuración Bubblegum, público o creador, capacidad libre y mínimo de 32 hojas.
- Reserva con wallet de reconocimiento opcional en la vista **Camping**. Si no se indica, la reserva funciona como en la base del proyecto.
- Emisión automática en la misma transacción cuando el contador proyectado llega exactamente a un hito.
- Vista **Emitidos** con DAS y mensajes claros de error de red/indexador.
- No se implementó la pestaña **Pendientes** ni la emisión posterior aislada: el alcance acordado fue solo la emisión combinada con la reserva.

## Prueba en Devnet

Estado reconfirmado por RPC durante la implementación; volver a comprobar justo antes de cada prueba, porque puede cambiar:

| Parcela | Dirección | Sector | Capacidad | Activas |
| --- | --- | --- | --- | --- |
| 1 | `GRgWWvDmXBKkFhJWgLiYmXNsoky1L1sLhDfFupbp6jQe` | Muelle Norte | 4 | 2 |
| 2 | `GrFctHCAu8iCYsXweA1aag8uZP6VpzgPsoVZ4CnsTj4W` | Muelle Sur | 4 | 2 |
| 4 | `BGfBADZxCoxd11crmmm5gecczmjkfr5tbugUjtCSh5bh` | Muelle Rojo | 8 | 3 |
| 5 | `6dfQutnc5yfen4JKdxDbvLG7s8SKuMWu4VVxyBEPWjD1` | Muelle ABC | 6 | 1 |

Las parcelas 3 y 6 no existían en esa consulta. Admin de pruebas: `G7nYQUQPyMFJv5m5bg7nvZ9XpZanvqM5p4S1TmpWA3HK`; camping PDA: `HQueE7eetmJPb8dgvZzA3F7pGbxPwRYXfEScCbKhu38W`. Wallet beneficiaria propuesta: la misma del admin.

1. Conectar la wallet del negocio y abrir **cNFTs**.
2. Crear el árbol público, guardar su dirección y la firma. Crear la colección, guardar su dirección y la URI. Validar el árbol.
3. En **Camping**, consultar el camping con el mismo admin y reconfirmar los contadores.
4. Reservar en la parcela 1 con `2` personas y la wallet de reconocimiento. Si las activas son `2`, debe quedar `3` y emitir `Reconocimiento 3 reservas #1` en la misma transacción.
5. Reservar en la parcela 5 con `1` persona y la wallet de reconocimiento. Si las activas son `1`, debe quedar `2` y **no emitir** cNFT.
6. Intentar una reserva en la parcela 2 con `5` personas. Debe rechazarse con `CapacidadExcedida` (código `6005`) y no debe cambiar el contador ni aparecer una hoja nueva.
7. Abrir **cNFTs** y pulsar **Actualizar**. Verificar nombre, parcela y propietario en DAS.
8. En Devnet Explorer, comprobar que la transacción con emisión contiene `crear_reserva` y `mintV2`, una sola firma de wallet y el ID de hoja obtenido de la transacción.

## Evidencias

| Evidencia | Estado |
| --- | --- |
| Typecheck | Ejecutado: `npm run typecheck` sin errores |
| Pruebas existentes | `npm run verificar`: 7/8 OK. Falla preexistente `contrato IDL camping_pesca valido`: la prueba espera `CampFish11111111111111111111111111111111111` y el IDL actual usa `EVCkpvMZhRSFcKTFBdUnBvf4exj88dPopsGawfY7sPXD`. No se modificó la prueba. |
| Build | Ejecutado: `npm run build` OK; solo aviso de tamaño de bundle. |
| Árbol público | Ejecutado: `5qr7tHtjqW88nDzxpMkwHwHC9DhMU7LV8KSArxJ68wQX`; capacidad `32`, público, creador `G7nYQUQPyMFJv5m5bg7nvZ9XpZanvqM5p4S1TmpWA3HK`, `0` emitidos antes del primer mint. Tx [RnvcG4…](https://explorer.solana.com/tx/RnvcG4UevA4Fm8GntuM8RyPaY6Nvt6t8YcUgF7VR1vsTnz5fy9ore2AC1zByE3SGDXNqsM3Ak9qxi6nDeftnicQ?cluster=devnet); logs: `CreateTreeV2` e `InitEmptyMerkleTree`. |
| Creación de colección `BubblegumV2` | Ejecutada: `8YpXNChgcSmY4cSUWrDywJsDWqVVXAHSgHtMwzLZxfB2`. Tx [2aYyUA…](https://explorer.solana.com/tx/2aYyUAy8WXdsHUyYYASeVN1UEu2c8KwFP1KVXLKTwwoGmDAWmLzBgzZGJ3EWD7nrZu922eG2BpdJdPv8RCJeWR7F?cluster=devnet); logs: `CreateCollectionV2`. |
| Reserva parcela 1 (2→3) con cNFT hito 3 | Ejecutada en la misma tx: [we5Mar…](https://explorer.solana.com/tx/we5MarU9i1rHGLpcb975hdfWVsWQ1K4cXJMhLhF4LXm8kupYTcvs8AaLFLmN4oLpuSy3NnAQyTrAY4srFmFGcV9?cluster=devnet). Logs: `CrearReserva` y `MintV2`; contador final de parcela 1: `3` activas / `5` total. |
| ID del cNFT | `4ATMQaMjebz1QWfh2zStYxPJUGTqp7XAGFmdUqhw3AFd` (hoja `0` del árbol, derivada de la transacción anterior). |
| Reserva parcela 5 (1→2) sin cNFT | Ejecutada: [V8vtkN…](https://explorer.solana.com/tx/V8vtkNvWrZeHePYjumpGpdca6TE4jA1bSvcssTsE2TcFvtoEZQdmgdCMqMYpoeKjY2okeshStgchDBHXRytHkKw?cluster=devnet). Solo `CrearReserva`, sin `MintV2`; contador final: `2` activas / `2` total. |
| Rechazo parcela 2 con 5 personas | Intentado: la app mostró `Unexpected error`, sin tx confirmada. La parcela 2 sigue en `2` activas / `4` total. El mensaje es genérico; hipótesis no verificada: el formato de error del RPC de Helius no fue traducido por la app. |
| Consulta DAS de emitidos | Ejecutada: `Reconocimiento 3 reservas`, parcela `#1`, propietario `G7nY…A3HK`. |
| Capturas guardadas | `frontend/taller-4-cnft/evidencias/arbol.png`, `BV2.png`, `reserva1.png`, `reserva2.png`, `error.png`, `actualizar.png`. |
| Tamaño real de la transacción con mint | Ejecutado: `847 bytes` según Explorer (antes confirmado por RPC `getTransaction`). Los logs de la tx dicen `Instruction: MintV2` e `Leaf asset ID: 4ATMQaMjebz1QWfh2zStYxPJUGTqp7XAGFmdUqhw3AFd`; Explorer muestra `Bubblegum: Unknown Instruction` porque no decodifica V2, pero los logs confirman la instrucción. |
| Medición de costo por emisión | Ejecutada: tx [we5Mar…](https://explorer.solana.com/tx/we5MarU9i1rHGLpcb975hdfWVsWQ1K4cXJMhLhF4LXm8kupYTcvs8AaLFLmN4oLpuSy3NnAQyTrAY4srFmFGcV9?cluster=devnet), cambio de saldo del fee payer `G7nY…A3HK` de `-◎0.00124188` (fee `◎0.00008`): reserva `◎0.00107188` + fee `◎0.00008` + `◎0.00009` enviados por System Program a la cuenta de configuración del árbol `2iu6BuJT…` (`◎0.00113792` al crearse → `◎0.00122792` ahora). Emisión aislada cNFT = `◎0.00009`. |
| Comparación de costo con Core | Ejecutada: tx `2QEGP4k8…` (Taller 3), fee payer `G7nY…A3HK` con `-◎0.00529968` (fee `◎0.00001`) y cuenta del Asset `DnZSzQdw…` con `+◎0.0042178` (216 bytes, atributos y plugins). Emisión aislada Core = `◎0.0042178`. |
| Pestaña de Pendientes | **No ejecutado**. |

Las cifras de emisión y comparación salen de las cuentas de cada transacción en Explorer. Las comisiones de prioridad de Phantom (`0.00008` vs `0.00001`) son ruido en la comparación.

Medición preliminar: se repitió con camping/parcela/reserva reales y direcciones generadas para árbol/colección, no con las cuentas finales: reserva sola `312 bytes`; reserva + `mintV2` `795 bytes`; con dos instrucciones de ComputeBudget `847 bytes`; siempre `1 firma`. Límite de serialización: `1232 bytes`. La transacción real con mint midió `847 bytes` según RPC `getTransaction` y ahora también según Explorer; la medición anterior se mantiene como preliminar porque no se repitió como un nuevo envío. La tx Core con asset midió `801 bytes` y la de creación del árbol `475 bytes`, según Explorer.

## Costo del árbol y emisión aislada

- El árbol cuesta `◎0.01134856` una sola vez: tx [RnvcG4…](https://explorer.solana.com/tx/RnvcG4UevA4Fm8GntuM8RyPaY6Nvt6t8YcUgF7VR1vsTnz5fy9ore2AC1zByE3SGDXNqsM3Ak9qxi6nDeftnicQ?cluster=devnet), `-◎0.01134856` = cuenta del árbol `◎0.01020064` (1880 bytes) + configuración `◎0.00113792` + fee `◎0.00001`.
- Cada cNFT agrega `◎0.00009` de emisión aislada (System Program → configuración del árbol `2iu6BuJT…`). El costo medio por cNFT es `(0.01134856 + n × 0.00009) / n`: con `n=1` ≈ `◎0.01143856`; con `n=32` ≈ `◎0.000445`.
- Core paga `◎0.0042178` por Asset (216 bytes de atributos y plugins). Con `n=2`, Core es más barato (`◎0.0084356` vs `◎0.01152856`); desde `n=3`, el cNFT es más barato (`◎0.01161856` vs `◎0.0126534`).
- La comparación no incluye el costo de crear la colección (ambos talleres la necesitan) ni la reserva en sí.
- Los valores salen de las cuentas de cada transacción en Explorer; las comisiones de prioridad de Phantom (`0.00008` vs `0.00001`) son ruido.

## Solución de problemas

| Síntoma | Acción |
| --- | --- |
| DAS devuelve error o no muestra el cNFT | Revisar `VITE_SOLANA_RPC_URL`, reiniciar Vite, esperar al indexador y pulsar **Actualizar** sin repetir la reserva. |
| El árbol rechaza el mint | Validar que sea público (o creado por la wallet), que le queden hojas y que la colección tenga el plugin `BubblegumV2`. |
| La reserva falla por capacidad | Revisar `reservas_activas` y capacidad de la parcela. El programa rechaza antes de cualquier emisión. |
| La transacción es demasiado grande | Repetir la medición con las direcciones reales; no agregar firmantes ni metadata extensa. |
