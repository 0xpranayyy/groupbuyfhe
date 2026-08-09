/** Prefer viem's short, human-readable error summary over its full multi-paragraph message. */
const REVERT_HINTS: Array<[RegExp, string]> = [
  [/bidder cap reached/i, "This deal is full — no seats left."],
  [/already bid/i, "This wallet already submitted a bid."],
  [/bidding closed|not open/i, "Bidding is closed for this deal."],
  [/wrong deposit|incorrect deposit|deposit/i, "Send exactly the fixed deposit amount shown above."],
  [/claimed amount incorrect/i, "That amount doesn't match what you owe — reveal again and retry."],
  [/pending claims/i, "Someone still hasn't claimed. Wait for the claim window, or until everyone claims."],
  [/only seller/i, "Only the deal seller can do that."],
  [/claim window|claimDeadline|too late|claim window closed/i, "The claim window has closed — unclaimed refunds go to the seller."],
  [/no pending claim/i, "No pending claim to finalize — request a claim first."],
  [/nothing to withdraw/i, "Nothing left to withdraw."],
  [/minQualifyingQty/i, "Invalid deal configuration (minimum quantity)."],
  [/user rejected|denied transaction|User rejected/i, "Transaction rejected in wallet."],
];

export function getErrorMessage(e: unknown): string {
  if (e && typeof e === "object") {
    const withShort = e as { shortMessage?: string; message?: string };
    const msg = withShort.shortMessage ?? withShort.message;
    if (msg) {
      for (const [re, hint] of REVERT_HINTS) {
        if (re.test(msg)) return hint;
      }
      return msg.length > 240 ? `${msg.slice(0, 240)}…` : msg;
    }
  }
  return String(e);
}
