import { createCofheConfig } from "@cofhe/react";
import { chains } from "@cofhe/sdk/chains";

export const cofheConfig = createCofheConfig({
  environment: "web",
  supportedChains: [chains.arbSepolia, chains.hardhat],
});
