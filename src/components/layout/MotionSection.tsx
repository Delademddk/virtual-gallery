"use client";

import {
  Children,
  type CSSProperties,
  type ElementType,
  type ReactNode,
} from "react";
import { useReveal } from "@/src/hooks/useReveal";

/** A section whose `[data-reveal]` descendants enter once, on first view. */
export default function MotionSection({
  id,
  className = "",
  children,
  style,
  "aria-label": ariaLabel,
}: {
  id?: string;
  className?: string;
  children: ReactNode;
  style?: CSSProperties;
  "aria-label"?: string;
}) {
  const ref = useReveal<HTMLElement>();
  return (
    <section
      ref={ref}
      id={id}
      className={`flow-section ${className}`.trim()}
      style={style}
      aria-label={ariaLabel}
    >
      {children}
    </section>
  );
}

/** Heading whose lines rise in one after another. Each child is one line. */
export function RevealLines({
  as: Tag = "h2",
  className,
  children,
}: {
  as?: ElementType;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Tag className={`reveal-lines ${className ?? ""}`.trim()} data-reveal="">
      {Children.toArray(children).map((line, i) => (
        <span
          key={i}
          className="reveal-line"
          style={{ "--line": i } as CSSProperties}
        >
          {line}
        </span>
      ))}
    </Tag>
  );
}
