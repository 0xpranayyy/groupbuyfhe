const FAQS = [
  {
    q: "What is a sealed-bid group buy?",
    a: "Everyone commits an encrypted offer — a max price and a quantity — for a bulk purchase. Nobody, including the seller, sees any individual offer. The deal only fills if the group's combined demand clears the seller's minimum.",
  },
  {
    q: "What does “clearing price” actually mean here?",
    a: "The seller posts a discrete ladder of prices. StackUp finds the highest price on that ladder where qualifying demand still meets the minimum — a uniform-price auction, computed on ciphertexts. Everyone who qualifies pays that one price, not their own max.",
  },
  {
    q: "What happens if the group doesn't hit the minimum?",
    a: "The deal dissolves. Every bidder gets their full deposit back, and nothing about any bid — not even the aggregate demand — is ever decrypted or revealed.",
  },
  {
    q: "What if I don't claim in time?",
    a: "After a deal clears, you have a fixed claim window to privately reveal what you owe and collect your refund. If the window ends before you claim, the seller can withdraw the remaining balance — including your unclaimed refund. Dissolved deals have no claim timeout; you can refund anytime.",
  },
  {
    q: "Can one person bid from many wallets?",
    a: "Yes. StackUp has no identity or sybil resistance. One entity can open several addresses and influence whether (or where) a deal clears. Encryption hides bid contents, not who is colluding across wallets. Treat that as a known v1 limitation.",
  },
  {
    q: "How is this different from a regular on-chain auction?",
    a: "Normal on-chain bids are public the moment they land in a transaction. StackUp's bids are encrypted client-side and stay encrypted through the entire tally — the chain computes on ciphertexts using Fhenix's CoFHE coprocessor, and only the minimum necessary outcome is ever decrypted.",
  },
  {
    q: "What is Fhenix CoFHE?",
    a: "CoFHE is Fhenix's coprocessor for Fully Homomorphic Encryption — it lets smart contracts compute directly on encrypted values (add, compare, select) without ever decrypting them, with decryption only happening on values a contract explicitly authorizes.",
  },
];

export function FAQ() {
  return (
    <section id="faq" className="section">
      <div className="section-inner">
        <div className="section-head">
          <p className="section-kicker">FAQ</p>
          <h2 className="section-title">Questions worth asking</h2>
        </div>
        <div className="faq-list">
          {FAQS.map((f) => (
            <details className="faq-item" key={f.q}>
              <summary>{f.q}</summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
