import { http } from "wagmi";
import { arbitrumSepolia, hardhat } from "wagmi/chains";
// Privy drives wagmi's connector state directly, so config comes from @privy-io/wagmi rather
// than wagmi itself — no manual connectors array needed, Privy manages that internally.
import { createConfig } from "@privy-io/wagmi";

export const wagmiConfig = createConfig({
  chains: [arbitrumSepolia, hardhat],
  transports: {
    [arbitrumSepolia.id]: http(),
    [hardhat.id]: http("http://127.0.0.1:8545"),
  },
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
