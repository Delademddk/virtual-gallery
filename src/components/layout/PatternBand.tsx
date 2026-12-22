"use client";

import { type CSSProperties } from "react";
import { useReveal } from "@/src/hooks/useReveal";

/**
 * Original decorative geometry inspired by weaving and repetition.
 * It is not a reproduction of kente, adinkra or any named traditional motif.
 *
 * The band is split into segments that slide in one after another the first
 * time it enters the viewport ("reveal"), or as part of the hero entrance
 * ("load"). Each segment shows its slice of one continuous pattern.
 */
export default function PatternBand({
  variant = "weft",
  mode = "reveal",
  segments = 5,
  className = "",
}: {
  variant?: "weft" | "step" | "check";
  mode?: "reveal" | "load";
  segments?: number;
  className?: string;
}) {
  const ref = useReveal<HTMLDivElement>();
  return (
    <div
      ref={mode === "reveal" ? ref : undefined}
      className={`pattern-band pattern-band--${variant} pattern-band--${mode} ${className}`.trim()}
      data-reveal={mode === "reveal" ? "" : undefined}
      style={{ "--segments": segments } as CSSProperties}
      aria-hidden="true"
    >
      {Array.from({ length: segments }, (_, i) => (
        <span key={i} style={{ "--i": i } as CSSProperties}>
          <span className="pattern-band__slide">
            <span className="pattern-band__weave" />
          </span>
        </span>
      ))}
    </div>
  );
}
