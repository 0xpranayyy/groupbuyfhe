export function PrivacyGuarantees() {
  return (
    <section id="privacy" className="section">
      <div className="section-inner">
        <div className="section-head">
          <p className="section-kicker">Privacy model</p>
          <h2 className="section-title">What's revealed, and when</h2>
          <p className="section-desc">
            Sealed-bid mechanisms are only as good as what they leak. Here's the exact disclosure boundary
            StackUp enforces on-chain.
          </p>
        </div>
        <div className="guarantee-grid">
          <div className="guarantee-card never">
            <h3>Never revealed, to anyone</h3>
            <ul>
              <li>Your individual max price</li>
              <li>Your individual quantity</li>
              <li>The raw aggregate demand — even if the deal clears</li>
              <li>Any bid at all, if the deal dissolves</li>
            </ul>
          </div>
          <div className="guarantee-card reveal">
            <h3>Revealed, deliberately</h3>
            <ul>
              <li>Whether each price tier hit the seller's minimum</li>
              <li>The single clearing price, only if some tier cleared</li>
              <li>Your own amount owed — only to you, only when you choose to claim</li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
