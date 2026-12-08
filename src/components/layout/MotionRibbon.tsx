"use client";
import { useScrollProgress } from "@/src/hooks/useScrollProgress";

/** Two type lines that drift with scroll; idle whenever off screen. */
export default function MotionRibbon() {
  const ref = useScrollProgress<HTMLElement>();
  return (
    <section
      ref={ref}
      className="motion-ribbon flow-section"
      aria-label="Art, culture and connection"
    >
      <div aria-hidden="true" className="ribbon-line">
        ART / CULTURE / CONNECTION / ART / CULTURE /
      </div>
      <div aria-hidden="true" className="ribbon-line ribbon-outline">
        SEE DIFFERENTLY / AZANIA / SEE DIFFERENTLY /
      </div>
    </section>
  );
}
