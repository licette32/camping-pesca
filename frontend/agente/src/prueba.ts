import "dotenv/config";
import { Keypair } from "@solana/web3.js";
import { SolanaAgentKit, KeypairWallet } from "solana-agent-kit";
import { resumenCamping } from "./plugins/camping-pesca/tools/resumenCamping";

const owner = process.argv[2] ?? process.env.OWNER;
const rpcUrl = process.env.RPC_URL;

if (!rpcUrl) {
  throw new Error("Falta RPC_URL en el entorno.");
}
if (!owner) {
  throw new Error("Falta OWNER en el entorno o como primer argumento.");
}

const wallet = new KeypairWallet(Keypair.generate(), rpcUrl);
const agente = new SolanaAgentKit(wallet, rpcUrl, {});

console.log(JSON.stringify(await resumenCamping(agente, { owner }), null, 2));
