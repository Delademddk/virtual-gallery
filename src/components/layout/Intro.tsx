"use client";

import Link from "next/link";
import { type CSSProperties } from "react";
import { ArrowDown, ArrowUpRight } from "lucide-react";
import { useScrollProgress } from "@/src/hooks/useScrollProgress";
import PatternBand from "./PatternBand";

export default function Intro() {
  const ref = useScrollProgress<HTMLElement>("hero");
  const statement = (
    <>
      Art, beyond
      <br />
      the frame.
    </>
  );

  return (
    <section
      ref={ref}
      id="top"
      className="cinematic-intro cinematic-flow cinematic-gallery flow-hero"
      aria-label="AZANIA gallery introduction"
    >
      <div className="cinematic-stage">
        <div className="cinematic-canvas" aria-hidden="true">
          <img
            src="/images/gallery-entrance-current.jpg"
            alt=""
            fetchPriority="high"
          />
        </div>
        <div className="cinematic-grain" aria-hidden="true" />
        <span className="hero-weave" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} style={{ "--i": i } as CSSProperties} />
          ))}
        </span>
        <span className="hero-arch" aria-hidden="true" />
        <div className="cinematic-copy flow-hero-copy">
          <span
            className="cinematic-overline hero-step"
            style={{ "--step": 0 } as CSSProperties}
          >
            GHANAIAN ART. A NEW DIMENSION.
          </span>
          <h1 className="kinetic-wordmark" aria-label="AZANIA">
            {"AZANIA".split("").map((letter, i) => (
              <span
                key={i}
                className="wordmark-glyph"
                aria-hidden="true"
                style={{ "--glyph-index": i } as CSSProperties}
              >
                {letter}
              </span>
            ))}
          </h1>
          <p
            className="cinematic-statement hero-step"
            style={{ "--step": 1 } as CSSProperties}
          >
            {statement}
          </p>
          <p
            className="cinematic-description hero-step"
            style={{ "--step": 2 } as CSSProperties}
          >
            A gallery of objects, expressions
            <br />
            and the stories they carry.
          </p>
          <Link
            href="/gallery"
            className="cinematic-entry hero-step"
            style={{ "--step": 3 } as CSSProperties}
          >
            Enter gallery <ArrowUpRight size={19} />
          </Link>
        </div>
        <Link
          href="/gallery"
          className="cinematic-mobile-entry hero-step"
          style={{ "--step": 3 } as CSSProperties}
        >
          Enter gallery <ArrowUpRight size={19} />
        </Link>
        <span className="cinematic-object-label hero-quiet">
          THE GALLERY / AZANIA
          <br />
          <span>Light. Material. Perspective.</span>
        </span>
        <div className="cinematic-footer hero-quiet">
          <a href="#collection" className="cinematic-scroll">
            <ArrowDown size={14} />
            <span>EXPLORE THE COLLECTION</span>
          </a>
          <span className="cinematic-chapter">OBJECTS / AZANIA</span>
          <a href="#collection" className="cinematic-skip">
            View collection
          </a>
        </div>
        <PatternBand variant="weft" mode="load" className="hero-band" />
      </div>
    </section>
  );
}
