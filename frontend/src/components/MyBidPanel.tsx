import { useState } from "react";
import { useAccount, usePublicClient, useWriteContract } from "wagmi";
import { useCofheClient } from "@cofhe/react";
import { FheTypes } from "@cofhe/sdk";
import { STACKUP_ABI, STACKUP_ADDRESS, STACKUP_CHAIN_ID } from "../lib/contract";
import { getErrorMessage } from "../lib/errors";
import { toast } from "../lib/toast";
import { waitForTx } from "../lib/tx";
import type { useMyBid } from "../lib/useDeal";
import { Countdown } from "./Countdown";

type Props = {
  status: number | undefined;
  claimDeadline: number | undefined;
  bid: ReturnType<typeof useMyBid>;
  onChanged: () => void;
};

export function MyBidPanel({ status, claimDeadline, bid, onChanged }: Props) {
  const { address } = useAccount();
  const cofhe = useCofheClient();
  const publicClient = usePublicClient({ chainId: STACKUP_CHAIN_ID as 421614 | 31337 });
  const { writeContractAsync } = useWriteContract();

  const [step, setStep] = useState<string | null>(null);
  const [revealedOwed, setRevealedOwed] = useState<number | null>(null);

  if (!bid.exists) return null;

  const claimWindowPassed =
    status === 2 && claimDeadline !== undefined && claimDeadline > 0 && Date.now() / 1000 >= claimDeadline;

  async function revealOwed() {
    if (!bid.owedHandle) return;
    try {
      setStep("Setting up a private access permit…");
      // withPermit() needs an active permit for this account+chain; created once, reused for the
      // claim-match decrypt below too since it's the same account/chain pairing.
      await cofhe.permits.getOrCreateSelfPermit();

      setStep("Unsealing your result privately…");
      const owed = await cofhe.decryptForView(bid.owedHandle, FheTypes.Uint32).withPermit().execute();
      setRevealedOwed(Number(owed));
      setStep(null);
    } catch (e) {
      setStep(null);
      toast.error(getErrorMessage(e));
    }
  }

  async function claimSettled() {
    if (revealedOwed === null || !STACKUP_ADDRESS || !address || !publicClient) return;
    try {
      setStep("Requesting claim on-chain…");
      const reqHash = await writeContractAsync({
        address: STACKUP_ADDRESS,
        abi: STACKUP_ABI,
        functionName: "requestSettledClaim",
        args: [revealedOwed],
        chainId: STACKUP_CHAIN_ID as 421614 | 31337,
      });
      // Must wait for this to actually confirm before reading the handle it wrote below —
      // otherwise this read can land before the write and return an unset (zero) handle.
      await waitForTx(publicClient, reqHash);

      setStep("Fetching verification proof…");
      const handle = (await publicClient.readContract({
        address: STACKUP_ADDRESS,
        abi: STACKUP_ABI,
        functionName: "pendingClaimMatchHandle",
        args: [address],
      })) as string;
      const result = await cofhe.decryptForTx(handle).withPermit().execute();

      setStep("Finalizing payout…");
      const finHash = await writeContractAsync({
        address: STACKUP_ADDRESS,
        abi: STACKUP_ABI,
        functionName: "finalizeSettledClaim",
        args: [result.decryptedValue !== 0n, result.signature],
        chainId: STACKUP_CHAIN_ID as 421614 | 31337,
      });

      setStep("Waiting for confirmation…");
      await waitForTx(publicClient, finHash);

      setStep(null);
      toast.success("Claim paid out — refund sent to your wallet.");
      onChanged();
    } catch (e) {
      setStep(null);
      toast.error(getErrorMessage(e));
    }
  }

  async function claimDissolved() {
    if (!STACKUP_ADDRESS || !publicClient) return;
    try {
      setStep("Refunding your deposit…");
      const hash = await writeContractAsync({
        address: STACKUP_ADDRESS,
        abi: STACKUP_ABI,
        functionName: "claimDissolvedRefund",
        args: [],
        chainId: STACKUP_CHAIN_ID as 421614 | 31337,
      });

      setStep("Waiting for confirmation…");
      await waitForTx(publicClient, hash);

      setStep(null);
      toast.success("Full deposit refunded.");
      onChanged();
    } catch (e) {
      setStep(null);
      toast.error(getErrorMessage(e));
    }
  }

  return (
    <div className="card">
      <h2>Your bid</h2>
      {bid.claimed && <p className="success">You've claimed your outcome for this deal.</p>}

      {!bid.claimed && status === 0 && <p className="muted">Bidding is still open. You're in.</p>}
      {!bid.claimed && status === 1 && <p className="muted">Deal is being evaluated — check back shortly.</p>}

      {!bid.claimed && status === 3 && (
        <>
          <p className="muted">The group didn't hit the minimum. Nothing about your bid was ever revealed.</p>
          <button className="primary" disabled={!!step} onClick={claimDissolved}>
            {step ?? "Claim full refund"}
          </button>
        </>
      )}

      {!bid.claimed && status === 2 && (
        <>
          {claimDeadline !== undefined && claimDeadline > 0 && (
            <Countdown
              deadline={claimDeadline}
              openSuffix="left to claim your refund"
              closedLabel="Claim window closed — unclaimed refunds go to the seller"
            />
          )}
          {claimWindowPassed ? (
            <p className="error">
              The claim window has ended. Any unclaimed refund may already be withdrawable by the seller.
            </p>
          ) : revealedOwed === null ? (
            <button className="secondary" disabled={!!step} onClick={revealOwed}>
              {step ?? "Reveal my result (private)"}
            </button>
          ) : (
            <>
              <p>
                You owe <strong className="num">{revealedOwed}</strong> credits at the clearing price. Only you
                can see this number.
              </p>
              <button className="primary" disabled={!!step} onClick={claimSettled}>
                {step ?? "Claim my refund"}
              </button>
            </>
          )}
        </>
      )}

      {step && <p className="step">{step}</p>}
    </div>
  );
}
