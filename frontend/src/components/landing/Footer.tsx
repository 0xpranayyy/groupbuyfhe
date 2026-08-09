import { Logo } from "../Logo";

export function Footer() {
  return (
    <footer className="section-inner">
      <div className="landing-footer">
        <Logo size={20} />
        <div className="landing-footer-links">
          <a href="https://cofhe-docs.fhenix.zone/" target="_blank" rel="noreferrer">
            CoFHE Docs
          </a>
          <a href="https://www.fhenix.io/" target="_blank" rel="noreferrer">
            Fhenix
          </a>
        </div>
        <a href="https://www.fhenix.io/" target="_blank" rel="noreferrer" className="powered-by-fhenix">
          <span>Powered by</span>
          <img src="/fhenix-logo.svg" alt="Fhenix" height="14" />
        </a>
      </div>
    </footer>
  );
}
