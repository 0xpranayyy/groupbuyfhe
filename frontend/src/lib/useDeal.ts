import { useReadContract } from "wagmi";
import { STACKUP_ABI, STACKUP_ADDRESS, STACKUP_CHAIN_ID } from "./contract";

function useField<T = unknown>(functionName: string, args?: readonly unknown[]) {
  const { data, refetch, isError, error } = useReadContract({
    address: STACKUP_ADDRESS,
    abi: STACKUP_ABI,
    functionName,
    args,
    chainId: STACKUP_CHAIN_ID as 421614 | 31337,
    query: { enabled: Boolean(STACKUP_ADDRESS), refetchInterval: 5000 },
  });
  return { value: data as T | undefined, refetch, isError, error };
}

export function useDeal() {
  const seller = useField<`0x${string}`>("seller");
  const status = useField<bigint>("status");
  const minQualifyingQty = useField<bigint>("minQualifyingQty");
  const depositCapCredits = useField<bigint>("depositCapCredits");
  const weiPerCredit = useField<bigint>("weiPerCredit");
  const biddingDeadline = useField<bigint>("biddingDeadline");
  const claimDeadline = useField<bigint>("claimDeadline");
  const claimWindow = useField<bigint>("claimWindow");
  const clearingPrice = useField<bigint>("clearingPrice");
  const clearingTierIndex = useField<bigint>("clearingTierIndex");
  const priceTiersLength = useField<bigint>("priceTiersLength");
  const biddersLength = useField<bigint>("biddersLength");
  const tierCount = useField<bigint>("tierCount");
  const depositWei = useField<bigint>("depositWei");
  const maxBidders = useField<bigint>("maxBidders");
  const maxQuantityPerBidder = useField<bigint>("maxQuantityPerBidder");

  const tiersLength = priceTiersLength.value ? Number(priceTiersLength.value) : 0;

  const tier0 = useField<bigint>("priceTiers", [0n]);
  const tier1 = useField<bigint>("priceTiers", [1n]);
  const tier2 = useField<bigint>("priceTiers", [2n]);
  const tier3 = useField<bigint>("priceTiers", [3n]);
  const tier4 = useField<bigint>("priceTiers", [4n]);
  const tier5 = useField<bigint>("priceTiers", [5n]);
  const tier6 = useField<bigint>("priceTiers", [6n]);
  const tier7 = useField<bigint>("priceTiers", [7n]);
  const allTiers = [tier0, tier1, tier2, tier3, tier4, tier5, tier6, tier7];
  const priceTiers = allTiers.slice(0, tiersLength).map((t) => (t.value !== undefined ? Number(t.value) : 0));

  const refetch = () => {
    [
      seller,
      status,
      minQualifyingQty,
      depositCapCredits,
      weiPerCredit,
      biddingDeadline,
      claimDeadline,
      claimWindow,
      clearingPrice,
      clearingTierIndex,
      priceTiersLength,
      biddersLength,
      tierCount,
      depositWei,
      maxBidders,
      maxQuantityPerBidder,
      ...allTiers,
    ].forEach((f) => f.refetch());
  };

  const loadError = seller.isError || status.isError;

  return {
    refetch,
    loadError,
    seller: seller.value,
    status: status.value !== undefined ? Number(status.value) : undefined,
    minQualifyingQty: minQualifyingQty.value !== undefined ? Number(minQualifyingQty.value) : undefined,
    depositCapCredits: depositCapCredits.value !== undefined ? Number(depositCapCredits.value) : undefined,
    weiPerCredit: weiPerCredit.value,
    biddingDeadline: biddingDeadline.value !== undefined ? Number(biddingDeadline.value) : undefined,
    claimDeadline: claimDeadline.value !== undefined ? Number(claimDeadline.value) : undefined,
    claimWindow: claimWindow.value !== undefined ? Number(claimWindow.value) : undefined,
    clearingPrice: clearingPrice.value !== undefined ? Number(clearingPrice.value) : undefined,
    clearingTierIndex: clearingTierIndex.value !== undefined ? Number(clearingTierIndex.value) : undefined,
    biddersCount: biddersLength.value !== undefined ? Number(biddersLength.value) : undefined,
    tierCount: tierCount.value !== undefined ? Number(tierCount.value) : undefined,
    depositWei: depositWei.value,
    maxBidders: maxBidders.value !== undefined ? Number(maxBidders.value) : undefined,
    maxQuantityPerBidder:
      maxQuantityPerBidder.value !== undefined ? Number(maxQuantityPerBidder.value) : undefined,
    priceTiers,
  };
}

export function useMyBid(address: `0x${string}` | undefined) {
  const { data, refetch } = useReadContract({
    address: STACKUP_ADDRESS,
    abi: STACKUP_ABI,
    functionName: "bids",
    args: address ? [address] : undefined,
    chainId: STACKUP_CHAIN_ID as 421614 | 31337,
    query: { enabled: Boolean(STACKUP_ADDRESS && address), refetchInterval: 5000 },
  });

  if (!data) return { exists: false, refetch };

  const [exists, maxPrice, quantity, owed, claimed] = data as [boolean, string, string, string, boolean];
  return { exists, maxPriceHandle: maxPrice, quantityHandle: quantity, owedHandle: owed, claimed, refetch };
}
