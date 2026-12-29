"use client";
import { type CSSProperties, type ReactNode } from "react";
import { useReveal } from "@/src/hooks/useReveal";

export function MotionStory({ children }: { children: ReactNode }) {
  const ref = useReveal<HTMLElement>();
  return (
    <section
      ref={ref}
      id="about"
      className="story section-wrap motion-story flow-section"
    >
      {children}
    </section>
  );
}
export function ScrollStatement() {
  const words = "Art has a place. Now, so do you.".split(" ");
  return (
    <h2
      className="scroll-statement"
      aria-label="Art has a place. Now, so do you."
      data-reveal=""
    >
      {words.map((word, i) => (
        <span
          key={i}
          aria-hidden="true"
          className={i > 3 ? "statement-italic" : ""}
          style={{ "--word-index": i } as CSSProperties}
        >
          {word}{" "}
        </span>
      ))}
    </h2>
  );
}
