import "../landing.css";
import { LandingNav } from "../components/landing/Nav";
import { Hero } from "../components/landing/Hero";
import { HowItWorks } from "../components/landing/HowItWorks";
import { PrivacyGuarantees } from "../components/landing/PrivacyGuarantees";
import { FAQ } from "../components/landing/FAQ";
import { Footer } from "../components/landing/Footer";

export default function LandingPage() {
  return (
    <div className="landing">
      <LandingNav />
      <Hero />
      <HowItWorks />
      <PrivacyGuarantees />
      <FAQ />
      <Footer />
    </div>
  );
}
