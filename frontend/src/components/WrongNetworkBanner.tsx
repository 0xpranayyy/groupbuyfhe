import { useAccount, useChainId, useSwitchChain } from "wagmi";
import { arbitrumSepolia, hardhat } from "wagmi/chains";
import { STACKUP_CHAIN_ID } from "../lib/contract";

const CHAIN_NAMES: Record<number, string> = {
  [arbitrumSepolia.id]: "Arbitrum Sepolia",
  [hardhat.id]: "your local Hardhat node",
};

export function WrongNetworkBanner() {
  const { isConnected } = useAccount();
  const chainId = useChainId();
  const { switchChain, isPending, error } = useSwitchChain();

  if (!isConnected || chainId === STACKUP_CHAIN_ID) return null;

  const targetName = CHAIN_NAMES[STACKUP_CHAIN_ID] ?? `chain ${STACKUP_CHAIN_ID}`;

  return (
    <div className="card" style={{ borderColor: "var(--danger)" }}>
      <h2 style={{ color: "var(--danger)" }}>Wrong network</h2>
      <p className="muted">
        Your wallet is connected to a different network than this deal lives on. Switch to{" "}
        <strong>{targetName}</strong> to bid, claim, or manage it.
      </p>
      <button
        className="primary"
        disabled={isPending}
        onClick={() => switchChain({ chainId: STACKUP_CHAIN_ID as 421614 | 31337 })}
      >
        {isPending ? "Switching…" : `Switch to ${targetName}`}
      </button>
      {error && <p className="error">{error.message}</p>}
    </div>
  );
}
