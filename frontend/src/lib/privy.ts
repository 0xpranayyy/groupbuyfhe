import type { PrivyClientConfig } from "@privy-io/react-auth";
import { arbitrumSepolia, hardhat } from "wagmi/chains";

export const PRIVY_APP_ID = import.meta.env.VITE_PRIVY_APP_ID as string | undefined;

export const privyConfig: PrivyClientConfig = {
  loginMethods: ["wallet", "email"],
  embeddedWallets: {
    ethereum: {
      createOnLogin: "users-without-wallets",
    },
    showWalletUIs: true,
  },
  supportedChains: [arbitrumSepolia, hardhat],
  defaultChain: arbitrumSepolia,
  appearance: {
    showWalletLoginFirst: true,
  },
};
