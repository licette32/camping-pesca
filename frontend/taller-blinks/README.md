# Taller 5 · Reserva rápida con Solana Actions y Blinks

Adaptación del Taller 5 al camping de pesca. La operación de la tarjeta es
`crear_reserva`, no la venta de café del ejemplo base.

| Ejemplo del taller | Este proyecto |
| --- | --- |
| Registro | Camping |
| Cliente | Parcela |
| Venta | Reserva |
| `registrar_venta` | `crear_reserva` |

El servidor **solo prepara** la transacción: calcula PDAs, lee el estado y
devuelve la transacción sin firmar en base64. No tiene claves privadas, no
firma y no envía nada a Devnet. La wallet del pescador revisa, firma y envía.

## Instalación

Desde `frontend/`:

```bash
npm install
cp .env.blink.example .env.blink.local
```

Completa **solo** `BLINK_OWNER` y `BLINK_PESCADOR` en `.env.blink.local` con
direcciones públicas: el admin del camping y la wallet Phantom que firmará.
El resto de valores ya viene con los marcadores correctos para la práctica:
parcela `2`, sector `Muelle Sur`, `2` personas y `2` noches.

`.env.blink.local` está ignorado por git (`frontend/.gitignore:6`). Nunca
pongas una clave privada ni una frase semilla. `.env.blink.example` es la
plantilla versionada y no contiene valores reales.

## Variables

| Variable | Uso |
| --- | --- |
| `BLINK_OWNER` | Pública del admin; semilla variable de la PDA del camping. |
| `BLINK_PESCADOR` | Pública de la wallet que debe firmar la reserva. |
| `BLINK_PARCELA` | ID de la parcela ofertada; por defecto `2`. |
| `BLINK_SECTOR` | Sector que debe coincidir con la cuenta on-chain; por defecto `Muelle Sur`. |
| `BLINK_CANTIDAD_PERSONAS` | Personas de la reserva; por defecto `2`. |
| `BLINK_NOCHES` | Noches de la reserva; por defecto `2`. |
| `BLINK_ORIGEN` | Origen de la página y del icono; por defecto `http://localhost:5173`. |
| `BLINK_RPC_URL` | RPC de Devnet; por defecto `https://api.devnet.solana.com`. |

Si el servidor arranca con los marcadores todavía presentes, fallará al
validar la dirección pública: es señal de que faltan esos dos valores.

## Rutas

| Ruta | Respuesta |
| --- | --- |
| `/actions.json` | Regla `/reserva-rapida` → `/api/actions/reserva-rapida`. |
| `/api/actions/reserva-rapida` `GET` | Título, icono, etiqueta y descripción de la tarjeta. |
| `/api/actions/reserva-rapida` `POST` | Recibe `{ "account": "..." }` y devuelve la transacción sin firmar. |
| `/reserva-rapida` | Página cliente que muestra la tarjeta y pide la firma. |

## Cómo levantar

Dos terminales en `frontend/`:

```bash
npm run blink:api
```

```bash
npm run dev
```

Abre `http://localhost:5173/reserva-rapida` sin conectar wallet para ver el
GET. Luego conecta la wallet configurada como `BLINK_PESCADOR` y pulsa
**Reservar parcela**.

## Guarda 403 y rechazos 409

El 403 es una **guarda de la tarjeta/API**: si el `account` del POST no es
`BLINK_PESCADOR`, el servidor responde 403 antes de leer cuentas o preparar
la transacción. El programa **no exige un pescador fijo**: esa comparación es
una política del blink para evitar firmar con la wallet equivocada; la
autorización real es la firma de la cuenta que aparece como `pescador`.

Con la wallet correcta, el 409 se usa para estado incompatible sin cambio:
parcela cerrada o inexistente, camping/parcela que no coinciden con la
tarjeta, capacidad excedida o reserva calculada ya ocupada. En todos esos
casos no se pide firma y no se escribe en Devnet.

El contador que se anota antes de preparar la Action es
`parcela.reservas_activas` (junto con `parcela.total_reservas`). La Action no
modifica ese contador en el servidor: cambia solo si la transacción se firma
y se ejecuta.

## Pruebas sin wallet

```bash
curl -i http://localhost:5173/actions.json
curl -i http://localhost:5173/api/actions/reserva-rapida
curl -i -X OPTIONS http://localhost:5173/api/actions/reserva-rapida
curl -i -X POST http://localhost:5173/api/actions/reserva-rapida \
  -H 'Content-Type: application/json' \
  -d '{"account":"no-es-una-direccion"}'
curl -i -X POST http://localhost:5173/api/actions/reserva-rapida \
  -H 'Content-Type: application/json' \
  -d '{"account":"11111111111111111111111111111111"}'
```

Esperado: `200`, `200`, `204` con CORS, `400` y `403`. La última usa una
pública válida distinta de `BLINK_PESCADOR`.

Ejecutado el 29 de noviembre de 2026 con direcciones públicas sintéticas
pasadas por variable de entorno en memoria; no se usó ningún valor real de
`.env.blink.local` ni clave privada.

Verificación local:

```bash
npm run blink:verificar
```

## Evidencias

| Evidencia | Estado | Detalle |
| --- | --- | --- |
| GET `/actions.json` | verificado | `200`; regla `/reserva-rapida` → `/api/actions/reserva-rapida`. |
| GET `/api/actions/reserva-rapida` | verificado | `200`; título, icono, etiqueta y descripción de parcela `#2`. |
| OPTIONS | verificado | `204`; CORS, `X-Action-Version: 2.4` y CAIP-2 de Devnet. |
| POST con `account` inválida | verificado | `400` «Dirección pública inválida.», sin firma. |
| Rechazo sin cambio de estado | verificado | `403` por wallet ajena, probado con curl: la tarjeta solo prepara la reserva para la wallet del pescador configurada y no se pidió ninguna firma. |
| Captura de la tarjeta | verificado | [`compra.png`](../public/compra.png), tomada en `/reserva-rapida`. |
| Firma con Phantom | verificado | `3YVCeYy6ftWdGWNgrMzJjPVshPxCQFJY34rpjaxhKiboBipd9mUutLT22eSSuZmYf8TiLzXBEkfYH4ksn6ZJtVwE`. |
| Transacción en Explorer Devnet | verificado | [Ver transacción](https://explorer.solana.com/tx/3YVCeYy6ftWdGWNgrMzJjPVshPxCQFJY34rpjaxhKiboBipd9mUutLT22eSSuZmYf8TiLzXBEkfYH4ksn6ZJtVwE?cluster=devnet). |
| Resultado on-chain | verificado | Success y Finalized; instrucción Crear Reserva en la parcela `2`. |
| Datos de la reserva | verificado | Parcela `GrFctHCAu8iCYsXweA1aag8uZP6VpzgPsoVZ4CnsTj4W`; reserva `8a7tYo3vVe5wazQQ1bL1peh7L9NexgwntfqfxBp39VMb`; 2 personas, 2 noches; pescador `G7nYQUQPyMFJv5m5bg7nvZ9XpZanvqM5p4S1TmpWA3HK`. |
| Antes/después de `reservas_activas` en la parcela 2 | verificado | `0 → 1`; [`antes.png`](../public/antes.png) y [`despues.png`](../public/despues.png). |
| Rechazo 409 | no ejecutado | No se probó capacidad excedida ni parcela cerrada. |

`npm test` tiene una falla anterior a este taller: `REFERENCIA_ID` en
`frontend/tests/integracion-cliente.test.ts:84`, ajena a los cambios del Taller 5.

### Capturas

[Antes](../public/antes.png) · [Tarjeta y compra](../public/compra.png) · [Después](../public/despues.png)
