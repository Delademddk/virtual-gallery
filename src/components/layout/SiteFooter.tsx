import Link from "next/link";
import { ArrowUp, ArrowUpRight } from "lucide-react";
import PatternBand from "./PatternBand";

export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <PatternBand variant="check" segments={6} className="site-footer__edge" />
      <div className="site-footer__main">
        <div className="site-footer__brand">
          <Link href="/" className="site-footer__wordmark">
            AZANIA<span>®</span>
          </Link>
          <p>Ghanaian art &amp; cultural heritage.</p>
        </div>
        <div className="site-footer__columns">
          <nav aria-label="Footer navigation">
            <span className="site-footer__label">VISIT</span>
            <Link href="/gallery">Enter gallery</Link>
            <a href="#collection">Collection</a>
            <a href="#themes">Discover</a>
            <a href="#about">Our story</a>
          </nav>
          <div>
            <span className="site-footer__label">PROJECT</span>
            <a
              href="https://github.com/Delademddk/virtual-gallery"
              target="_blank"
              rel="noreferrer"
            >
              CSSD 315 / Group project <ArrowUpRight size={16} />
            </a>
          </div>
        </div>
      </div>
      <div className="site-footer__bottom">
        <i>Art, beyond the frame.</i>
        <a href="#top">
          Back to top <ArrowUp size={16} />
        </a>
      </div>
    </footer>
  );
}
