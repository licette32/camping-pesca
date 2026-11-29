import "dotenv/config";
import * as readline from "readline";
import { Keypair } from "@solana/web3.js";
import { ChatOpenAI } from "@langchain/openai";
import { createReactAgent } from "@langchain/langgraph/prebuilt";
import { HumanMessage } from "@langchain/core/messages";
import { tool as crearTool } from "@langchain/core/tools";
import { MemorySaver } from "@langchain/langgraph";
import { SolanaAgentKit, KeypairWallet } from "solana-agent-kit";
import CampingPescaPlugin from "./plugins/camping-pesca";

const rpcUrl = process.env.RPC_URL;
if (!rpcUrl) {
  throw new Error("Falta RPC_URL en la configuración del agente.");
}

const llm = new ChatOpenAI({
  model: process.env.LLM_MODEL || "local-model",
  configuration: {
    baseURL: process.env.LLM_BASE_URL || "http://localhost:1234/v1",
    apiKey: process.env.LLM_API_KEY || "lm-studio",
  },
  temperature: 0,
});

const wallet = new KeypairWallet(Keypair.generate(), rpcUrl);
const solanaAgent = new SolanaAgentKit(wallet, rpcUrl, {}).use(
  CampingPescaPlugin
);
const tools = solanaAgent.actions.map((action: any) =>
  crearTool(
    async (inputs: any) =>
      JSON.stringify(await action.handler(solanaAgent, inputs)),
    {
      name: action.name,
      description: action.description,
      schema: action.schema,
    }
  )
);

const agent = createReactAgent({
  llm,
  tools: tools as any,
  checkpointSaver: new MemorySaver(),
  messageModifier: `Eres el asistente de consulta del camping cuyo admin es ${process.env.OWNER}.
Para responder preguntas sobre su estado actual, solicita la herramienta
CAMPING_RESUMEN y utiliza los datos que devuelva.
No inventes parcelas, reservas ni importes. Si la herramienta falla o indica
que el camping no existe, comunícalo sin presentar un resumen como válido.
Los totales corresponden a cuentas que existen hoy, no a ventas históricas ni a SOL.
'noches' es el análogo del monto: suma de noches de las reservas activas; no
existen campos sku, descripcion ni monto en este programa.
parcela_con_mas_reservas solo es único cuando hay un ganador con más reservas.
Si hay_empate es true, menciona todas las parcelas empatadas; si todas tienen
cero reservas, di que todavía no hay una parcela destacada.
Responde en español y menciona la dirección del camping cuando corresponda.`,
});

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  prompt: ">>>> Tú: ",
});

console.log(`Agente de consulta listo. Escribe 'exit' para salir.`);
rl.prompt();

for await (const input of rl) {
  if (input.toLowerCase() === "exit") break;

  try {
    const respuesta = await agent.invoke(
      { messages: [new HumanMessage(input)] },
      { configurable: { thread_id: "sesion-1" } }
    );

    const ultimo = respuesta.messages[respuesta.messages.length - 1];
    console.log(`\nAgente: ${ultimo.content}\n`);
  } catch (error) {
    console.error("Error:", error);
  }

  rl.prompt();
}

rl.close();
