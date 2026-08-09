import { formatEther } from "viem";

type Props = {
  priceTiers: number[];
  minQualifyingQty: number | undefined;
  status: number | undefined;
  clearingPrice: number | undefined;
  clearingTierIndex: number | undefined;
  weiPerCredit: bigint | undefined;
};

export function TierLadder({ priceTiers, minQualifyingQty, status, clearingPrice, clearingTierIndex, weiPerCredit }: Props) {
  return (
    <div className="card">
      <h2>Price ladder</h2>
      <p className="muted">
        Minimum qualifying quantity: <strong>{minQualifyingQty ?? "…"}</strong> units. The deal clears at the
        highest tier where encrypted demand still meets the minimum — discovered without ever decrypting an
        individual bid.
      </p>
      <table>
        <thead>
          <tr>
            <th>Tier</th>
            <th>Price (credits)</th>
            <th>≈ ETH / unit</th>
            <th>Outcome</th>
          </tr>
        </thead>
        <tbody>
          {priceTiers.map((price, i) => {
            const isWinner = status === 2 && clearingTierIndex === i;
            let outcome = "—";
            if (status === 2) outcome = isWinner ? "Clearing price" : "";
            if (status === 3) outcome = "Dissolved — never revealed";
            return (
              <tr key={i} style={isWinner ? { fontWeight: 700 } : undefined}>
                <td className="num">#{i}</td>
                <td className="num">{price}</td>
                <td className="num">{weiPerCredit ? formatEther(weiPerCredit * BigInt(price)) : "…"}</td>
                <td>{outcome}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {status === 2 && (
        <p className="success">Cleared at {clearingPrice} credits/unit (tier #{clearingTierIndex}).</p>
      )}
      {status === 3 && <p className="error">Group never hit the minimum — every bid dissolves unrevealed.</p>}
    </div>
  );
}
