import { SolanaAgentKit } from "solana-agent-kit";
import { resumenCamping } from "./tools/resumenCamping";
import ResumenCampingAction from "./actions/resumenCamping";

const CampingPescaPlugin = {
  name: "camping-pesca",
  methods: { resumenCamping },
  actions: [ResumenCampingAction],
  initialize(agent: SolanaAgentKit) {
    Object.entries(this.methods).forEach(([name, fn]) => {
      if (typeof fn === "function") {
        (this.methods as any)[name] = fn.bind(null, agent);
      }
    });
  },
};

export default CampingPescaPlugin;
