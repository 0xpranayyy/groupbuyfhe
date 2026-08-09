const STEPS = [
  {
    n: "01",
    title: "Encrypt your bid",
    desc: "Your max price and quantity are encrypted in your browser before they ever leave it — using Fhenix's cofhejs SDK, not a server.",
  },
  {
    n: "02",
    title: "The contract tallies blind",
    desc: "For every price tier, the contract homomorphically sums qualifying demand directly on ciphertexts. No bid is ever decrypted to compute it.",
  },
  {
    n: "03",
    title: "Only pass/fail is revealed",
    desc: "Once tallied, only “did this tier hit the minimum?” is decrypted on-chain — per tier. Individual bids and the raw total stay sealed forever.",
  },
  {
    n: "04",
    title: "Clear together, or dissolve",
    desc: "If a tier cleared, everyone settles at that one price — privately confirming only their own amount. If not, every deposit refunds in full.",
  },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" className="section">
      <div className="section-inner">
        <div className="section-head">
          <p className="section-kicker">Mechanism</p>
          <h2 className="section-title">One clearing price, discovered blind</h2>
          <p className="section-desc">
            StackUp runs a sealed-bid uniform-price auction entirely on encrypted data. Here's what happens
            between the moment you bid and the moment the deal settles.
          </p>
        </div>
        <div className="steps-grid">
          {STEPS.map((s) => (
            <div className="step-card" key={s.n}>
              <div className="step-num">{s.n}</div>
              <h3 className="step-title">{s.title}</h3>
              <p className="step-desc">{s.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
