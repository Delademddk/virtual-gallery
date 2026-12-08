"use client";

import { useEffect, useRef } from "react";

/**
 * One-shot entrances. Every `[data-reveal]` element inside the returned ref
 * (including the ref itself) starts as "pending" and becomes "shown" the first
 * time it enters the viewport. It never replays on scroll-up.
 *
 * Server markup has no pending state, so content stays visible without
 * JavaScript. Elements already on screen at mount, and visitors who prefer
 * reduced motion, are shown immediately with no animation.
 */
export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const targets = [
      ...(root.matches("[data-reveal]") ? [root] : []),
      ...root.querySelectorAll<HTMLElement>("[data-reveal]"),
    ];
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !("IntersectionObserver" in window)) {
      targets.forEach((node) => (node.dataset.reveal = "shown"));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).dataset.reveal = "shown";
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    for (const node of targets) {
      if (node.dataset.reveal === "shown") continue;
      const box = node.getBoundingClientRect();
      if (box.top < innerHeight * 0.88 && box.bottom > 0) {
        node.dataset.reveal = "shown";
        continue;
      }
      node.dataset.reveal = "pending";
      observer.observe(node);
    }
    return () => observer.disconnect();
  }, []);
  return ref;
}
