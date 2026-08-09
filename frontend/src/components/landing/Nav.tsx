import { Link } from "react-router-dom";
import { Logo } from "../Logo";

export function LandingNav() {
  return (
    <div className="section-inner">
      <nav className="landing-nav">
        <Link to="/" className="logo-link">
          <Logo size={26} />
        </Link>
        <div className="landing-nav-links">
          <a href="#how-it-works">How it works</a>
          <a href="#privacy">Privacy</a>
          <a href="#faq">FAQ</a>
          <Link to="/app">
            <button className="primary">Launch app</button>
          </Link>
        </div>
      </nav>
    </div>
  );
}
