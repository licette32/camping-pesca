import { z } from "zod";
import { resumenCamping } from "../tools/resumenCamping";

type AgentAction = {
  name: string;
  description: string;
  similes: string[];
  examples: any[];
  schema: any;
  handler: (agent: any, input: any) => Promise<any>;
};

const ResumenCampingAction: AgentAction = {
  name: "CAMPING_RESUMEN",
  description:
    "Consulta el estado actual del camping de Solana configurado en OWNER: " +
    "parcelas existentes, reservas activas, noches totales y parcela con más reservas. " +
    "En este programa 'noches' es el análogo del monto: es la suma de noches de las reservas activas. " +
    "No existen campos sku, descripcion ni monto, y los totales no facturan ni representan saldos de SOL. " +
    "Los contadores históricos pueden incluir IDs cerrados; solo se cuentan las cuentas que existen. " +
    "Úsala para cualquier pregunta sobre el camping configurado.",
  similes: [
    "resumen del camping",
    "mis parcelas",
    "reservas activas",
    "noches totales",
    "parcela con más reservas",
  ],
  examples: [
    [
      {
        input: {},
        output: { status: "success", result: { existe: true, total_parcelas: 2 } },
        explanation: "Fragmento ilustrativo del resumen del camping configurado.",
      },
    ],
  ],
  schema: z.object({}),
  handler: async (agent: any) => {
    try {
      return { status: "success", result: await resumenCamping(agent) };
    } catch (e) {
      return { status: "error", message: (e as Error).message };
    }
  },
};

export default ResumenCampingAction;
