import { useMemo, useState } from "react";
import { useAccount, usePublicClient, useWriteContract } from "wagmi";
import { useCofheClient } from "@cofhe/react";
import { Encryptable } from "@cofhe/sdk";
import { formatEther } from "viem";
import { STACKUP_ABI, STACKUP_ADDRESS, STACKUP_CHAIN_ID } from "../lib/contract";
import { getErrorMessage } from "../lib/errors";
import { toast } from "../lib/toast";
import { waitForTx } from "../lib/tx";

type Props = {
  depositWei: bigint | undefined;
  priceTiers: number[];
  maxQuantityPerBidder: number | undefined;
  biddersCount: number | undefined;
  maxBidders: number | undefined;
  onSubmitted: () => void;
};

export function BidForm({
  depositWei,
  priceTiers,
  maxQuantityPerBidder,
  biddersCount,
  maxBidders,
  onSubmitted,
}: Props) {
  const { address } = useAccount();
  const cofhe = useCofheClient();
  const publicClient = usePublicClient({ chainId: STACKUP_CHAIN_ID as 421614 | 31337 });
  const { writeContractAsync } = useWriteContract();

  const [maxPrice, setMaxPrice] = useState("");
  const [quantity, setQuantity] = useState("");
  const [step, setStep] = useState<string | null>(null);

  const seatsLeft =
    maxBidders !== undefined && biddersCount !== undefined ? maxBidders - biddersCount : undefined;

  const validationError = useMemo(() => {
    if (!maxPrice || !quantity) return null;
    const price = Number(maxPrice);
    const qty = Number(quantity);
    if (!Number.isInteger(price) || price <= 0) return "Max price must be a positive whole number.";
    if (!Number.isInteger(qty) || qty <= 0) return "Quantity must be a positive whole number.";
    if (priceTiers.length > 0 && !priceTiers.includes(price)) {
      return `Max price must be one of the ladder tiers: ${priceTiers.join(", ")}.`;
    }
    if (maxQuantityPerBidder !== undefined && qty > maxQuantityPerBidder) {
      return `Quantity cannot exceed ${maxQuantityPerBidder} units per bidder.`;
    }
    if (seatsLeft !== undefined && seatsLeft <= 0) return "This deal is full — no seats left.";
    return null;
  }, [maxPrice, quantity, priceTiers, maxQuantityPerBidder, seatsLeft]);

  const canSubmit =
    address && maxPrice && quantity && depositWei !== undefined && !step && !validationError;

  async function handleSubmit() {
    if (!address || !STACKUP_ADDRESS || !publicClient || validationError) return;
    try {
      setStep("Encrypting your bid locally…");
      const [inMaxPrice, inQuantity] = await cofhe
        .encryptInputs([Encryptable.uint32(BigInt(maxPrice)), Encryptable.uint32(BigInt(quantity))])
        .execute();

      setStep("Submitting sealed bid on-chain…");
      const hash = await writeContractAsync({
        address: STACKUP_ADDRESS,
        abi: STACKUP_ABI,
        functionName: "submitBid",
        args: [inMaxPrice, inQuantity],
        value: depositWei,
        chainId: STACKUP_CHAIN_ID as 421614 | 31337,
      });

      setStep("Waiting for confirmation…");
      await waitForTx(publicClient, hash);

      setStep(null);
      setMaxPrice("");
      setQuantity("");
      toast.success("Sealed bid submitted — your max price and quantity stay encrypted.");
      onSubmitted();
    } catch (e) {
      setStep(null);
      toast.error(getErrorMessage(e));
    }
  }

  const tierHint = priceTiers.length > 0 ? priceTiers.join(", ") : "…";

  return (
    <div className="card">
      <h2>Submit a sealed bid</h2>
      <p className="muted">
        Your max price and quantity are encrypted in your browser before they ever leave it. Nobody — not the
        seller, not other bidders, not this app — ever sees them.
      </p>
      <div className="row">
        <div className="field" style={{ flex: 1 }}>
          <label>Max price (credits/unit)</label>
          <input
            type="number"
            min={0}
            step={1}
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            placeholder={`e.g. ${priceTiers[priceTiers.length - 1] ?? 11}`}
            list="tier-prices"
          />
          <datalist id="tier-prices">
            {priceTiers.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </div>
        <div className="field" style={{ flex: 1 }}>
          <label>Quantity (units)</label>
          <input
            type="number"
            min={1}
            max={maxQuantityPerBidder}
            step={1}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            placeholder="e.g. 20"
          />
        </div>
      </div>
      <p className="muted">
        Ladder tiers: <span className="num">{tierHint}</span>
        {maxQuantityPerBidder !== undefined && (
          <>
            {" "}
            · Max qty: <span className="num">{maxQuantityPerBidder}</span>
          </>
        )}
        {seatsLeft !== undefined && (
          <>
            {" "}
            · Seats left: <span className="num">{seatsLeft}</span>
            {maxBidders !== undefined && <> / {maxBidders}</>}
          </>
        )}
      </p>
      <p className="muted">
        Deposit required: <span className="num">{depositWei !== undefined ? `${formatEther(depositWei)} ETH` : "…"}</span>{" "}
        (same fixed amount for every bidder, refunded down to what you actually owe once the deal clears).
      </p>
      {validationError && <p className="error">{validationError}</p>}
      <button className="primary" disabled={!canSubmit} onClick={handleSubmit}>
        {step ?? "Submit sealed bid"}
      </button>
      {step && <p className="step">{step}</p>}
    </div>
  );
}
