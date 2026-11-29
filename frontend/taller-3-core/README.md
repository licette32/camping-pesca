# Taller 3 — Reconocimientos con Metaplex Core

Variante independiente de `camping-pesca` para la rama `taller-3-core`. No depende del Blink del Taller 5.

## Instalación

Desde `frontend/`:

```bash
npm install
npm run typecheck
node --import tsx --test tests/reconocimientos.test.ts
npm run dev
```

Variables: `VITE_SOLANA_RPC_URL` apunta a Devnet. No se usa ninguna clave privada ni archivo `.env` con secretos.

## Regla del reconocimiento

- Contador: `Parcela.reservas_activas`.
- Instrucción que lo incrementa: `crear_reserva`.
- Instrucción que lo reduce: `cancelar_reserva`.
- Hitos: `1`, `3` y `5` reservas activas.
- La app proyecta `reservasActivas + 1` antes de enviar y emite solo si el resultado es exactamente un hito.
- Duplicados: compara `camping PDA + ID de parcela + hito` en los atributos de los Assets de la colección.
- La wallet conectada firma como `pescador`, paga y es la autoridad de la colección. La wallet beneficiaria del NFT no firma.

## Datos on-chain y autoridades

- Core guarda en la cuenta del Asset: nombre, propietario, URI, referencia a la colección y plugins.
- Los atributos on-chain guardan: `hito`, `cliente` (ID de parcela), `sector`, `negocio` y `camping`.
- La imagen y la descripción viven fuera de Solana, en el JSON público al que apunta la URI.
- El programa del camping verifica noches ≥ 1, personas ≥ 1, capacidad de la parcela, pertenencia de la parcela al camping y firmas/PDAs. **No verifica nada sobre reconocimientos**: no valida hitos, NFTs, colección, propietario ni unicidad; esa comprobación es del frontend antes del envío.
- La autoridad de congelamiento la conserva la wallet del negocio. El Asset nace con `PermanentFreezeDelegate` en `frozen: true` y autoridad `UpdateAuthority`; por eso el negocio puede descongelarlo.

## Metadata

- JSON: `https://raw.githubusercontent.com/licette32/camping-pesca/taller-3-core/frontend/public/reconocimientos/metadata.json`
- Imagen: `https://raw.githubusercontent.com/licette32/camping-pesca/taller-3-core/frontend/public/logo-camping-pesca.png`

Antes de crear la colección, pushear primero `frontend/public/reconocimientos/metadata.json` y `frontend/public/logo-camping-pesca.png` en la rama `taller-3-core`, y comprobar ambas URLs en una ventana sin sesión.

## Prueba en Devnet

1. Conectar la wallet del negocio en la app. El admin del camping usado en las pruebas es `G7nYQUQPyMFJv5m5bg7nvZ9XpZanvqM5p4S1TmpWA3HK`; el camping PDA es `HQueE7eetmJPb8dgvZzA3F7pGbxPwRYXfEScCbKhu38W`.

2. Abrir **Reconocimientos**, indicar ese admin y pegar la URL del JSON.
3. Crear la colección y guardar su dirección y la firma.
4. En **Camping**, consultar el camping con el mismo admin. Estado inicial: parcela 1 con `0` activas, parcela 2 con `1`, parcela 4 con `2`.
5. Hacer una reserva en la parcela 1 con wallet de reconocimiento. Debe quedar `1` activa y emitir `Reconocimiento 1 reserva` en la misma transacción.
6. Hacer una reserva en la parcela 2 con wallet de reconocimiento. Debe quedar `2` activas y **no emitir** NFT.
7. Hacer una reserva en la parcela 4 con wallet de reconocimiento. Debe quedar `3` activas y emitir `Reconocimiento 3 reservas` en la misma transacción.
8. Rechazo: intentar una reserva en la parcela 2 con `5` personas. Debe fallar con `CapacidadExcedida`; el contador no cambia y no aparece un Asset nuevo.
9. Verificar en Devnet Explorer las instrucciones de `crear_reserva` y `create` de Metaplex Core, además del owner, URI, atributos y estado congelado del Asset.

## Evidencias

| Evidencia | Estado |
| --- | --- |
| Typecheck | Ejecutado: `npm run typecheck` |
| Pruebas unitarias nuevas | Ejecutadas: `node --import tsx --test tests/reconocimientos.test.ts` |
| Creación de colección | Ejecutada: colección `G4LQpzxzYTSp58bdXFweN5JJX7rn6j5tdz6YESR8GEYU`; tx [636R8SxH…](https://explorer.solana.com/tx/636R8SxH1gB7yPNbJs5Lf9CHvYkSLJniu3yfqvpCQU45996TMoMnsrdUFNPxBKeFudq6diHdbyFLwX5oSxRvbWYK?cluster=devnet) (`CreateCollectionV2`) |
| Reserva parcela 1 (0→1) con NFT hito 1 | Ejecutada: tx [2QEGP4k8…](https://explorer.solana.com/tx/2QEGP4k8p8UYr6Pe16jTDjrkz1vBfNxkCqzqJf2bzDLJydbkEfDJf9fjQvMoSEZ4w6WNnjRjWoP991YKFrLyYDDo?cluster=devnet); NFT [DnZSzQdwh…](https://explorer.solana.com/address/DnZSzQdwhRB2kzacLaNTMKddHhskUJ8BbMmTsRfhPGY4?cluster=devnet) (`Reconocimiento 1 reserva`) |
| Reserva parcela 2 (1→2) sin NFT | Ejecutada: tx [3exSWH6Y…](https://explorer.solana.com/tx/3exSWH6YZvgfdZkChda3ABHtXWCgQ8HGXE5jcDU2LXFgT14Cyc6K6AKUs9s1LmiZgXzuuAwVkCxD7koZ7qGCMv2n?cluster=devnet); sin instrucción `create` de Core ni Asset nuevo |
| Reserva parcela 4 (2→3) con NFT hito 3 | Ejecutada: tx [hmFxP2xf…](https://explorer.solana.com/tx/hmFxP2xfbzEkUWStpXcVHKnqy17FhYWXmP9usiAg2NQU96yRhyUQ3xcPbmh134FUoCaLymdNPfPUA9vVddMJ74a?cluster=devnet); NFT [HQwHPf1c…](https://explorer.solana.com/address/HQwHPf1cTDoseid3T1p9JcWaMiGCb2GJRTCuQMb848wj?cluster=devnet) (`Reconocimiento 3 reservas`) |
| Rechazo parcela 2 con 5 personas | Rechazo por validación del programa mostrado por la app (capacidad de la parcela 2: 4), no por error de red; mensaje: `CapacidadExcedida: La cantidad de personas excede la capacidad de la parcela` (código 6005). No hay tx fallida confirmada en Explorer |
| En Explorer del NFT | Propietario de ambos Assets: `G7nYQUQPyMFJv5m5bg7nvZ9XpZanvqM5p4S1TmpWA3HK`. Atributos hito 1: `hito=1`, `cliente=1`, `sector=Muelle Norte`, `negocio=Camping Lago Azul`, `camping=HQueE7eetmJPb8dgvZzA3F7pGbxPwRYXfEScCbKhu38W`. Atributos hito 3: `hito=3`, `cliente=4`, `sector=Muelle Rojo`, `negocio=Camping Lago Azul`, `camping=HQueE7eetmJPb8dgvZzA3F7pGbxPwRYXfEScCbKhu38W`. Congelado: **sí** (`permanentFreezeDelegate.frozen=true`, autoridad `UpdateAuthority`) |
| Capturas guardadas | `frontend/taller-3-core/evidencias/reserva1.png`, `reserva2.png`, `reserva3.png`, `falloReserva.png` |
| Pestaña de Pendientes | Implementada desde la spec; **no ejecutada** |
| Medición de costo de emisión | **No ejecutada** |

Nota: `EVCkpvMZhRSFcKTFBdUnBvf4exj88dPopsGawfY7sPXD` es el ID del programa del camping, no la colección Core. Las firmas `2nvHws…`, `3exSWH…` y `4AziMZ…` que se compartieron son reservas sin instrucción de Core; `3exSWH…` corresponde a la fila sin emisión, y las emisiones verificadas están en las firmas `2QEGP4k8…` y `hmFxP2xf…`.
