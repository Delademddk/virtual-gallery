import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import Intro from "@/src/components/layout/Intro";
import Entrance from "@/src/components/layout/Entrance";
import StudyCollection from "@/src/components/gallery/StudyCollection";
import MotionRibbon from "@/src/components/layout/MotionRibbon";
import {
  MotionStory,
  ScrollStatement,
} from "@/src/components/layout/MotionStory";
import AdmissionFinale from "@/src/components/layout/AdmissionFinale";
import CollectionThemes from "@/src/components/layout/CollectionThemes";
import CloserLook from "@/src/components/layout/CloserLook";
import VisitGuide from "@/src/components/layout/VisitGuide";
import MotionSection, {
  RevealLines,
} from "@/src/components/layout/MotionSection";
import SiteFooter from "@/src/components/layout/SiteFooter";
import PatternBand from "@/src/components/layout/PatternBand";
import { type CSSProperties } from "react";

export default function Home() {
  return (
    <>
      <Entrance />
      <a className="skip-link" href="#collection">
        Skip introduction
      </a>
      <header className="site-header cinematic-header">
        <Link href="/" className="small-logo">
          AZANIA®
        </Link>
        <span className="header-caption">
          An independent perspective on art.
        </span>
        <nav aria-label="Main navigation">
          <a href="#collection">Collection</a>
          <a href="#themes">Discover</a>
          <a href="#about">Our story</a>
          <Link href="/gallery" className="entry-link">
            Enter gallery <ArrowUpRight size={16} />
          </Link>
        </nav>
      </header>
      <main id="homepage-main" tabIndex={-1}>
        <Intro />
        <MotionSection id="collection" className="collection section-wrap">
          <div className="section-label reveal" data-reveal="">
            <span>01 / THE COLLECTION</span>
            <span>AN EXHIBITION IN THE MAKING</span>
          </div>
          <div className="section-heading">
            <RevealLines>
              A different
              <i>way of seeing.</i>
            </RevealLines>
            <p className="reveal reveal-late" data-reveal="">
              A space for Ghanaian art, objects and the stories they carry. Our
              first collection is taking shape.
            </p>
          </div>
          <StudyCollection />
        </MotionSection>
        <PatternBand variant="step" />
        <MotionRibbon />
        <CollectionThemes />
        <PatternBand variant="weft" segments={6} />
        <MotionStory>
          <div className="section-label reveal" data-reveal="">
            <span>03 / THE IDEA</span>
            <span>ROOTED IN CULTURE. OPEN TO EVERYONE.</span>
          </div>
          <div className="story-layout">
            <div className="story-visual" data-reveal="">
              <span className="story-mark" aria-hidden="true">
                A.
              </span>
              <figure
                className="story-frame story-frame--back"
                style={{ "--layer": 0 } as CSSProperties}
              >
                <img
                  src="/images/artifacts/golden-stool.jpg"
                  alt="Golden stool, rendered from the gallery model"
                  loading="lazy"
                />
              </figure>
              <figure
                className="story-frame story-frame--front"
                style={{ "--layer": 1 } as CSSProperties}
              >
                <img
                  src="/images/artifacts/akuaba.jpg"
                  alt="Akuaba doll, rendered from the gallery model"
                  loading="lazy"
                />
              </figure>
            </div>
            <div>
              <ScrollStatement />
              <p className="reveal reveal-late" data-reveal="">
                AZANIA is a virtual exhibition exploring Ghanaian art and
                cultural heritage. We are bringing the experience of a gallery
                into a space you can visit from anywhere.
              </p>
              <p className="reveal reveal-late" data-reveal="">
                Look closer. Take your time. Discover the people, materials and
                ideas behind the work.
              </p>
              <a href="#visit" className="underlined-link">
                Discover the space <ArrowUpRight size={18} />
              </a>
            </div>
          </div>
        </MotionStory>
        <CloserLook />
        <MotionSection id="visit" className="visit section-wrap">
          <div className="section-label reveal" data-reveal="">
            <span>05 / THE SPACE</span>
            <span>FROM A SCREEN TO A SENSE OF PLACE</span>
          </div>
          <div className="visit-grid">
            <div>
              <RevealLines>
                Beyond
                <i>the frame.</i>
              </RevealLines>
              <p className="reveal reveal-late" data-reveal="">
                A view inside the gallery you can explore. Discover the team’s
                Blender-built space, move between its displays and find your own
                perspective.
              </p>
              <Link href="/gallery" className="pill-button">
                Explore the room <ArrowUpRight size={20} />
              </Link>
            </div>
            <Link
              href="/gallery"
              className="architecture-preview reveal reveal-image"
              data-reveal=""
              aria-label="Enter the actual 3D gallery"
            >
              <img
                src="/images/gallery-interior.jpg"
                alt="Rendered interior of the actual AZANIA gallery, showing skylights and exhibits on pedestals"
                loading="lazy"
              />
              <span>
                INSIDE THE GALLERY <ArrowUpRight size={20} />
              </span>
            </Link>
          </div>
        </MotionSection>
        <VisitGuide />
        <AdmissionFinale />
      </main>
      <SiteFooter />
    </>
  );
}
