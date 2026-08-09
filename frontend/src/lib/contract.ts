import type { Abi } from "viem";
import stackUpAbi from "./StackUpAbi.json";

export const STACKUP_ABI = stackUpAbi as Abi;

export const STACKUP_ADDRESS = import.meta.env.VITE_STACKUP_ADDRESS as `0x${string}` | undefined;

// Which chain the deal above actually lives on — explicit rather than relying on wagmi's
// disconnected-default chain (chains[0]), which would silently point reads at the wrong network.
export const STACKUP_CHAIN_ID = Number(import.meta.env.VITE_CHAIN_ID ?? 421614);

export const DealStatus = {
  Open: 0,
  Evaluating: 1,
  Cleared: 2,
  Dissolved: 3,
} as const;

export const DealStatusLabel: Record<number, string> = {
  0: "Open for bids",
  1: "Evaluating",
  2: "Cleared",
  3: "Dissolved",
};
