# Agente de consulta · camping_pesca

Agente de **solo lectura** para el camping desplegado en Devnet. No firma
transacciones, no transfiere activos y no necesita la clave privada del admin.
La identidad que crea el SDK en memoria es temporal y no es la autoridad del
camping.

## Instalación

Requiere Node.js 22.12 o superior (según el material del taller). Desde esta
carpeta:

```bash
npm install
```

## Variables de entorno

Copia `.env.example` a `.env` y completa:

| Variable       | Uso |
| -------------- | --- |
| `RPC_URL`      | Endpoint de Devnet accesible desde el agente. |
| `OWNER`        | Public key del **admin** del camping. No es el Program ID ni la PDA del camping. Es la única semilla variable de `pdaCamping`. |
| `LLM_BASE_URL` | URL base del servidor compatible con Chat Completions (ej.: `http://localhost:1234/v1`). |
| `LLM_MODEL`    | Identificador del modelo cargado o habilitado. |
| `LLM_API_KEY`  | Credencial del proveedor del modelo; para LM Studio sirve `lm-studio`. |

`LLM_BASE_URL`, `LLM_MODEL` y `LLM_API_KEY` los usa solo el asistente (`npm start`): la prueba directa no necesita modelo. No existe una variable `NEGOCIO`: la PDA del camping depende solo de `OWNER`.
Mantén `.env` fuera del repositorio. No pongas credenciales del modelo en
variables `VITE_*`.

## Qué consulta la herramienta

La action `CAMPING_RESUMEN` llama a `resumenCamping`, que:

1. Deriva la PDA del camping con `pdaCamping(OWNER)` (`["camping", admin]`).
2. Si no existe, devuelve `existe: false` y un `motivo`.
3. Deriva las parcelas con IDs `1..totalParcelas` y descarta los huecos de
   cuentas cerradas mediante `fetchAllMaybeParcela`.
4. Deriva las reservas de cada parcela con IDs `1..totalReservas` y descarta
   las cuentas cerradas mediante `fetchAllMaybeReserva`.
5. Calcula los indicadores en TypeScript, antes de entregárselos al modelo.

Resultados: `total_parcelas`, `total_parcelas_historicas`,
`total_reservas_activas`, `total_reservas_historicas`, `noches_totales`,
`personas_totales`, `parcela_con_mas_reservas`, `hay_empate`,
`parcelas_empatadas` y el detalle de cada parcela con sus reservas.

`noches` es el análogo del monto en este programa: suma de noches de las
reservas activas. No existen campos `sku`, `descripcion` ni `monto`; los
totales no son facturación histórica ni saldos de SOL. Los contadores
históricos (`totalParcelas`, `totalReservas`) pueden superar la cantidad de
cuentas vivas porque los IDs no se reutilizan tras un cierre.

`parcela_con_mas_reservas` solo se informa si hay un ganador único con más de
cero reservas. Si hay empate, `hay_empate` es `true` y se listan todas en
`parcelas_empatadas`. Si todas tienen cero, el ganador es `null`.

Los campos `u64` se convierten antes de devolver JSON: los contadores se
validan contra `Number.MAX_SAFE_INTEGER` y los IDs se entregan como string
decimal. Nunca se devuelven `bigint`, `Uint8Array` ni datos de la envoltura
de la cuenta.

## Prueba directa (sin modelo)

Desde `frontend/agente/`:

```bash
npx tsc -p .
npx tsx src/prueba.ts
```

También puedes pasar el `OWNER` como primer argumento; tiene prioridad sobre
la variable de entorno y no requiere editar código:

```bash
npx tsx src/prueba.ts <PUBKEY_DEL_ADMIN>
```

La salida es el JSON ya serializable. Con el admin correcto debe aparecer
`existe: true`; compara dirección, parcelas y reservas con la aplicación.

### Comprobación del caso sin camping

Genera una public key válida cualquiera y pásala como argumento:

```bash
node --input-type=module -e "import { Keypair } from '@solana/web3.js'; console.log(Keypair.generate().publicKey.toBase58())"
npx tsx src/prueba.ts <PUBKEY_ALEATORIA>
```

Esperamos `existe: true` solo para el admin real. Para la pública aleatoria
esperamos:

```json
{
  "existe": false,
  "motivo": "No existe un camping para el admin ... en la red configurada."
}
```

Si obtienes un error de conexión, aún no hubo una lectura válida. Restaura la
consulta normal omitiendo el argumento o usando el `OWNER` correcto. Esta
comprobación no crea el camping que falta.

Evidencia registrada en Devnet con un admin inexistente y sin modelo:

```json
{
  "existe": false,
  "motivo": "No existe un camping para el admin 11111111111111111111111111111111 en la red configurada."
}
```

`npx tsc -p .` terminó sin errores. La comprobación con el admin real quedó
registrada en la sección **Evidencias**.

## Asistente

Con el servidor del modelo accesible y `.env` completo:

```bash
npm start
```

Contrasta cada respuesta con el JSON de la prueba directa. Si el modelo no
solicita la herramienta, revisa su soporte de tool calling y la descripción
de la action.

También se puede usar sin modo interactivo, redirigiendo la pregunta por pipe:

```bash
echo "¿Cuántas parcelas tiene el camping y qué parcela tiene más reservas?" | npx tsx src/agent.ts
```

## Evidencias

Ejecutado el 29 de noviembre de 2026 desde `frontend/agente/`. No se incluye
ninguna credencial ni el contenido del `.env` real.

### Prueba directa con el OWNER real

Comando: `npx tsx src/prueba.ts` (sin argumentos, toma `OWNER` del `.env`).
Salida completa:

```json
{
  "existe": true,
  "direccion": "HQueE7eetmJPb8dgvZzA3F7pGbxPwRYXfEScCbKhu38W",
  "nombre": "Camping Lago Azul",
  "admin": "G7nYQUQPyMFJv5m5bg7nvZ9XpZanvqM5p4S1TmpWA3HK",
  "total_parcelas": 3,
  "total_parcelas_historicas": 4,
  "total_reservas_activas": 2,
  "total_reservas_historicas": 3,
  "noches_totales": 8,
  "personas_totales": 8,
  "parcela_con_mas_reservas": {
    "id": "4",
    "sector": "Muelle Rojo",
    "direccion": "BGfBADZxCoxd11crmmm5gecczmjkfr5tbugUjtCSh5bh",
    "reservas": 2,
    "noches": 8
  },
  "hay_empate": false,
  "parcelas_empatadas": [],
  "parcelas": [
    {
      "direccion": "GRgWWvDmXBKkFhJWgLiYmXNsoky1L1sLhDfFupbp6jQe",
      "id": "1",
      "sector": "Muelle Norte",
      "capacidadPersonas": 4,
      "reservasActivas": 0,
      "totalReservas": 1,
      "reservasEncontradas": 0,
      "noches": 0,
      "reservas": []
    },
    {
      "direccion": "GrFctHCAu8iCYsXweA1aag8uZP6VpzgPsoVZ4CnsTj4W",
      "id": "2",
      "sector": "Muelle Sur",
      "capacidadPersonas": 4,
      "reservasActivas": 0,
      "totalReservas": 0,
      "reservasEncontradas": 0,
      "noches": 0,
      "reservas": []
    },
    {
      "direccion": "BGfBADZxCoxd11crmmm5gecczmjkfr5tbugUjtCSh5bh",
      "id": "4",
      "sector": "Muelle Rojo",
      "capacidadPersonas": 8,
      "reservasActivas": 2,
      "totalReservas": 2,
      "reservasEncontradas": 2,
      "noches": 8,
      "reservas": [
        {
          "direccion": "FAYLLDRagU3A4QEuXP9iWPMjPepeGbBoM2jQ97NrazCG",
          "id": "1",
          "pescador": "G7nYQUQPyMFJv5m5bg7nvZ9XpZanvqM5p4S1TmpWA3HK",
          "cantidadPersonas": 6,
          "noches": 5
        },
        {
          "direccion": "55Bq1jLB6HmGXC7LwmbrRWXMB1F9A6kt2kxM76WnhGEJ",
          "id": "2",
          "pescador": "G7nYQUQPyMFJv5m5bg7nvZ9XpZanvqM5p4S1TmpWA3HK",
          "cantidadPersonas": 2,
          "noches": 3
        }
      ]
    }
  ]
}
```

### Caso sin camping

Comando: `npx tsx src/prueba.ts 11111111111111111111111111111111`. El primer
argumento tiene prioridad sobre la variable `OWNER`, por lo que no fue necesario
editar el `.env`. Salida:

```json
{
  "existe": false,
  "motivo": "No existe un camping para el admin 11111111111111111111111111111111 en la red configurada."
}
```

### Versiones instaladas

Declaradas en `package.json` / fijadas en `package-lock.json`:

| paquete | declarado | instalado |
| --- | --- | --- |
| `@langchain/openai` | `^1.4.5` | `1.8.5` |
| `@langchain/core` | `^1.1.46` | `1.5.1` |
| `@langchain/langgraph` | `^1.3.0` | `1.7.5` |
| `solana-agent-kit` | `^2.0.10` | `2.0.10` |

`npm ls @langchain/core --all` mostró además una copia anidada
`@langchain/core@0.3.80` dentro de `solana-agent-kit@2.0.10`.

### Diagnóstico del id de la llamada a la herramienta

Con un script temporal (borrado al terminar) se invocó el LLM con la tool real
`CAMPING_RESUMEN` y se imprimieron sólo ids y nombres. El id **no** vino vacío
ni ausente; el `ToolMessage` armado a mano lo conservó:

```json
{"llamadas":[{"nombre":"CAMPING_RESUMEN","id":"fc_..."}],"crudos":[{"nombre":"CAMPING_RESUMEN","id":"fc_..."}]}
{"toolMessage":{"id":"fc_...","conservaId":true}}
```

Dentro del grafo, `ToolNode` sí entregó un `ToolMessage` con el mismo
`tool_call_id`, pero sin `Symbol(langchain.message)`: provenía de la copia
anidada `@langchain/core@0.3.80`, así que
`ToolMessage.isInstance(...) === false` para el `@langchain/core@1.5.1` que usa
el convertidor de `@langchain/openai`. Ese convertidor omitió `tool_call_id` en
el segundo mensaje enviado a Groq, que respondió 400.

### Variantes probadas, una por vez, sin editar `.env`

- a) `ChatOpenAI` con `streaming: false` explícito: sigue fallando con el mismo 400.
- b) `LLM_MODEL=openai/gpt-oss-20b` pasado sólo por variable de entorno: sigue fallando con el mismo 400.
- c) Wrapper mínimo que asigna `call_N` a los `tool_calls` sin id: sigue fallando con el mismo 400 (el id ya llegaba presente).
- Prueba adicional: crear las tools con `@langchain/core/tools@1.5.1` en lugar de `createLangchainTools` del SDK: funciona.

**Problema y solución:** las tools del SDK devolvían un `ToolMessage` de otra
copia de `@langchain/core`, que el convertidor de OpenAI no reconoció y al que
le quitó `tool_call_id`; se crean ahora las tools con el `@langchain/core` de la
app para que el mensaje sea compatible.

### Asistente ejecutado por pipe (después del fix)

Comandos y respuestas:

```text
$ printf '%s\n' '¿Cuántas parcelas tiene el camping y qué parcela tiene más reservas?' | npm start
Agente: El camping **Camping Lago Azul** (dirección: **HQueE7eetmJPb8dgvZzA3F7pGbxPwRYXfEScCbKhu38W**) cuenta con **3 parcelas** en funcionamiento.

La parcela con más reservas es la **parcela 4**, ubicada en el sector **Muelle Rojo** (dirección: **BGfBADZxCoxd11crmmm5gecczmjkfr5tbugUjtCSh5bh**). Actualmente tiene **2 reservas activas**, sumando **8 noches** reservadas.
```

```text
$ printf '%s\n' '¿Cuántas reservas activas hay?' | npm start
Agente: Hay **2 reservas activas** en el camping.

Dirección del camping: **HQueE7eetmJPb8dgvZzA3F7pGbxPwRYXfEScCbKhu38W**.
```

```text
$ printf '%s\n' '¿Cuántas noches suman las reservas activas?' | npm start
Agente: Las reservas activas suman **8 noches** en total.

Dirección del camping: **HQueE7eetmJPb8dgvZzA3F7pGbxPwRYXfEScCbKhu38W**.
```

La tercera consulta se repitió porque la primera tanda se cortó por timeout;
la repetición terminó con la respuesta mostrada. `npm run typecheck` terminó sin
errores y los scripts temporales de diagnóstico fueron borrados.

### Respuesta del asistente vs. datos

| pregunta | respuesta del asistente | dato según prueba directa | coincide | verificado en la app web |
| --- | --- | --- | --- | --- |
| ¿Cuántas parcelas tiene el camping y qué parcela tiene más reservas? | 3 parcelas; parcela 4 (Muelle Rojo), 2 reservas y 8 noches | 3 parcelas activas; ID 4, Muelle Rojo, 2 reservas, 8 noches | sí | pendiente |
| ¿Cuántas reservas activas hay? | 2 | 2 | sí | pendiente |
| ¿Cuántas noches suman las reservas activas? | 8 | 8 | sí | pendiente |
| Dirección del camping (aparece en las tres respuestas) | `HQueE7eetmJPb8dgvZzA3F7pGbxPwRYXfEScCbKhu38W` | `HQueE7eetmJPb8dgvZzA3F7pGbxPwRYXfEScCbKhu38W` | sí | pendiente |

### Problemas encontrados

- `llama-3.3-70b-versatile` fue dado de baja por Groq y devolvía 404
  `model_not_found`; se usa `openai/gpt-oss-120b`.
- Error 400 por `tool_call_id` faltante: ver el diagnóstico y la solución
  más arriba.

### Qué se ejecutó y qué no

Se ejecutaron: la carga de `.env`, la prueba directa con el `OWNER` real, el
caso sin camping, tres preguntas al asistente por pipe con
`openai/gpt-oss-120b` en Groq (la herramienta `CAMPING_RESUMEN` fue
invocada y las respuestas coinciden con la prueba directa) y
`npm run typecheck` sin errores. El agente es de solo lectura: no se firmó
ninguna transacción.

No se comprobó todavía: la verificación manual de las cifras en la aplicación
web, la pregunta sobre qué parcelas están activas por pipe, una sesión
interactiva con varias preguntas seguidas, una clave inválida ni un servidor
local (LM Studio).
