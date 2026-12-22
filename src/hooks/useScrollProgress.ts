"use client";

import { useEffect, useRef } from "react";

/**
 * Scroll-linked progress written to `--motion-p` without React renders.
 * Listens to scroll only while the element is on screen, so off-screen
 * sections cost nothing. Reduced motion leaves the resting value in place.
 */
export function useScrollProgress<T extends HTMLElement>(
  mode: "travel" | "hero" = "travel",
) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let listening = false;
    const render = () => {
      frame = 0;
      if (media.matches) {
        node.style.removeProperty("--motion-p");
        return;
      }
      const box = node.getBoundingClientRect();
      const raw =
        mode === "hero"
          ? -box.top / Math.max(1, innerHeight * 0.9)
          : (innerHeight - box.top) / Math.max(1, innerHeight + box.height);
      const clamped = Math.max(0, Math.min(1, raw));
      node.style.setProperty("--motion-p", clamped.toFixed(4));
    };
    const update = () => {
      if (!frame) frame = requestAnimationFrame(render);
    };
    const listen = (on: boolean) => {
      if (on === listening) return;
      listening = on;
      if (on) {
        addEventListener("scroll", update, { passive: true });
        addEventListener("resize", update);
        update();
      } else {
        removeEventListener("scroll", update);
        removeEventListener("resize", update);
      }
    };
    const observer = new IntersectionObserver(([entry]) =>
      listen(entry.isIntersecting),
    );
    observer.observe(node);
    media.addEventListener("change", update);
    render();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      listen(false);
      media.removeEventListener("change", update);
    };
  }, [mode]);
  return ref;
}
