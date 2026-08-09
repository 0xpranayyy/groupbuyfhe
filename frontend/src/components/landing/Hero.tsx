import { Link } from "react-router-dom";

export function Hero() {
  return (
    <div className="section-inner hero">
      <div>
        <span className="eyebrow">
          <span className="dot" />
          Built on Fhenix CoFHE
        </span>
        <h1 className="hero-title">
          Bid blind.
          <br />
          Clear as <span className="hl">one price</span>.
        </h1>
        <p className="hero-sub">
          Everyone submits an encrypted max price and quantity. The contract tallies demand across
          ciphertexts and checks it against the seller's minimum — without ever decrypting a single bid.
          Hit the minimum and the group clears at one price. Miss it and every deposit comes back untouched.
        </p>
        <div className="hero-actions">
          <Link to="/app">
            <button className="primary btn-lg">Launch app</button>
          </Link>
          <a href="#how-it-works">
            <button className="btn-lg">How it works</button>
          </a>
        </div>
      </div>

      <div className="diagram" aria-hidden="true">
        <div className="diagram-stack-wrap">
          <div className="diagram-stack">
            <div className="diagram-bar below">
              <div className="fill" style={{ width: "34%" }} />
            </div>
            <div className="diagram-bar below">
              <div className="fill" style={{ width: "54%" }} />
            </div>
            <div className="diagram-bar above">
              <div className="fill" style={{ width: "76%" }} />
            </div>
            <div className="diagram-bar above">
              <div className="fill" style={{ width: "92%" }} />
            </div>
          </div>
          <div className="diagram-threshold">
            <span>Seller's minimum</span>
          </div>
        </div>
        <p className="diagram-caption">Sealed bids stack up until the group crosses the line.</p>
      </div>
    </div>
  );
}
