import { useState } from "react";
import { usePublicClient, useWriteContract } from "wagmi";
import { useCofheClient } from "@cofhe/react";
import { STACKUP_ABI, STACKUP_ADDRESS, STACKUP_CHAIN_ID } from "../lib/contract";
import { getErrorMessage } from "../lib/errors";
import { toast } from "../lib/toast";
import { waitForTx } from "../lib/tx";
import { Countdown } from "./Countdown";

type Props = {
  status: number | undefined;
  tierCount: number | undefined;
  biddingDeadline: number | undefined;
  claimDeadline: number | undefined;
  /** Seller-only controls (withdraw). Evaluate/finalize are permissionless on-chain. */
  isSeller: boolean;
  onChanged: () => void;
};

export function AdminPanel({
  status,
  tierCount,
  biddingDeadline,
  claimDeadline,
  isSeller,
  onChanged,
}: Props) {
  const cofhe = useCofheClient();
  const publicClient = usePublicClient({ chainId: STACKUP_CHAIN_ID as 421614 | 31337 });
  const { writeContractAsync } = useWriteContract();

  const [step, setStep] = useState<string | null>(null);

  const deadlinePassed = biddingDeadline !== undefined && Date.now() / 1000 >= biddingDeadline;
  const claimWindowPassed =
    claimDeadline !== undefined && claimDeadline > 0 && Date.now() / 1000 >= claimDeadline;

  // evaluate / finalize are permissionless — any connected wallet can unblock a stuck deal.
  const showLifecycle = status === 0 || status === 1;
  const showWithdraw = isSeller && status === 2;

  if (!showLifecycle && !showWithdraw && !(isSeller && status === 3)) {
    return null;
  }

  async function evaluate() {
    if (!STACKUP_ADDRESS || !publicClient) return;
    try {
      setStep("Closing bidding & computing tier demand…");
      const hash = await writeContractAsync({
        address: STACKUP_ADDRESS,
        abi: STACKUP_ABI,
        functionName: "evaluate",
        args: [],
        chainId: STACKUP_CHAIN_ID as 421614 | 31337,
      });

      setStep("Waiting for confirmation…");
      await waitForTx(publicClient, hash);

      setStep(null);
      toast.success("Bidding closed — tier demand computed.");
      onChanged();
    } catch (e) {
      setStep(null);
      toast.error(getErrorMessage(e));
    }
  }

  async function finalizeDeal() {
    if (!STACKUP_ADDRESS || !publicClient || !tierCount) return;
    try {
      const tierResults: boolean[] = [];
      const signatures: `0x${string}`[] = [];
      for (let k = 0; k < tierCount; k++) {
        setStep(`Revealing tier ${k + 1}/${tierCount}…`);
        const handle = (await publicClient.readContract({
          address: STACKUP_ADDRESS,
          abi: STACKUP_ABI,
          functionName: "tierClearedHandle",
          args: [BigInt(k)],
        })) as string;
        const result = await cofhe.decryptForTx(handle).withoutPermit().execute();
        tierResults.push(result.decryptedValue !== 0n);
        signatures.push(result.signature);
      }

      setStep("Posting clearing outcome on-chain…");
      const hash = await writeContractAsync({
        address: STACKUP_ADDRESS,
        abi: STACKUP_ABI,
        functionName: "finalize",
        args: [tierResults, signatures],
        chainId: STACKUP_CHAIN_ID as 421614 | 31337,
      });

      setStep("Waiting for confirmation…");
      await waitForTx(publicClient, hash);

      setStep(null);
      toast.success("Clearing outcome posted on-chain.");
      onChanged();
    } catch (e) {
      setStep(null);
      toast.error(getErrorMessage(e));
    }
  }

  async function withdraw() {
    if (!STACKUP_ADDRESS || !publicClient) return;
    try {
      setStep("Withdrawing proceeds…");
      const hash = await writeContractAsync({
        address: STACKUP_ADDRESS,
        abi: STACKUP_ABI,
        functionName: "withdrawProceeds",
        args: [],
        chainId: STACKUP_CHAIN_ID as 421614 | 31337,
      });

      setStep("Waiting for confirmation…");
      await waitForTx(publicClient, hash);

      setStep(null);
      toast.success("Proceeds withdrawn.");
      onChanged();
    } catch (e) {
      setStep(null);
      toast.error(getErrorMessage(e));
    }
  }

  return (
    <div className="card">
      <h2>{isSeller ? "Seller controls" : "Deal actions"}</h2>
      {!isSeller && showLifecycle && (
        <p className="muted">
          Evaluate and finalize are permissionless — any connected wallet can run them after the deadline so an
          absent seller can't strand deposits.
        </p>
      )}
      {status === 0 && (
        <>
          <p className="muted">
            {deadlinePassed ? "Bidding window has closed." : "Bidding is still open — wait for the deadline."}
          </p>
          <button className="secondary" disabled={!deadlinePassed || !!step} onClick={evaluate}>
            {step ?? "Close bidding & evaluate"}
          </button>
        </>
      )}
      {status === 1 && (
        <button className="secondary" disabled={!!step} onClick={finalizeDeal}>
          {step ?? "Reveal clearing outcome"}
        </button>
      )}
      {showWithdraw && (
        <>
          <p className="muted">
            You can withdraw once every bidder has claimed, or once the claim window ends — whichever comes
            first. Unclaimed refunds after the window go to you.
          </p>
          {claimDeadline !== undefined && claimDeadline > 0 && (
            <Countdown
              deadline={claimDeadline}
              openSuffix="until claim window ends (then you can force-withdraw)"
              closedLabel="Claim window ended — you can withdraw now"
            />
          )}
          <button className="secondary" disabled={!!step} onClick={withdraw}>
            {step ?? (claimWindowPassed ? "Withdraw proceeds (claim window ended)" : "Withdraw proceeds")}
          </button>
        </>
      )}
      {isSeller && status === 3 && <p className="muted">Deal dissolved — nothing to withdraw.</p>}
      {step && <p className="step">{step}</p>}
    </div>
  );
}
