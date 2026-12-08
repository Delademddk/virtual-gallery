"use client";

import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { ArrowUpRight, Plus } from "lucide-react";
import { useReveal } from "@/src/hooks/useReveal";
import { RevealLines } from "./MotionSection";

const details = [
  {
    title: "Surface",
    heading: "Follow the light across the surface.",
    text: "Look at the folds of the headwrap, the face and the necklace. Notice how raised edges catch the light while recessed areas stay in shadow.",
    image: "/images/exhibit-portrait.jpg",
    alt: "Close view of the portrait bust from the AZANIA Blender gallery",
    scale: 1.5,
    x: 0,
    y: 10,
    markerX: 53,
    markerY: 46,
  },
  {
    title: "Composition",
    heading: "See how it holds together.",
    text: "Follow the outline from the headwrap down to the shoulders. Notice the balance between the face, the jewellery and the empty space around the figure.",
    image: "/images/exhibit-portrait.jpg",
    alt: "Three-quarter render showing the complete portrait bust from the gallery",
    scale: 1,
    x: 0,
    y: 0,
    markerX: 45,
    markerY: 62,
  },
  {
    title: "Context",
    heading: "Look at the setting, too.",
    text: "See how the portrait is presented beneath the arch. The pedestal, lighting and surrounding space change how you encounter the form. Its maker and cultural background are still being researched.",
    image: "/images/exhibit-portrait-context.jpg",
    alt: "The same portrait bust on its pedestal beneath the arch in the actual gallery",
    scale: 1,
    x: 0,
    y: 0,
    markerX: 53,
    markerY: 53,
  },
];

// One layer per distinct photograph: switching views zooms within a layer
// and crossfades between layers, so the window never changes size.
const layers = [...new Set(details.map((item) => item.image))];

export default function CloserLook() {
  const ref = useReveal<HTMLElement>();
  const [active, setActive] = useState(0);
  const detail = details[active];
  const style = {
    "--marker-x": `${detail.markerX}%`,
    "--marker-y": `${detail.markerY}%`,
  } as CSSProperties;
  return (
    <section
      ref={ref}
      id="closer-look"
      className="closer-look section-wrap flow-section"
      style={style}
    >
      <div className="section-label reveal" data-reveal="">
        <span>04 / THE ART OF NOTICING</span>
        <span>A SMALL DETAIL CAN CHANGE THE WHOLE VIEW.</span>
      </div>
      <div className="closer-layout">
        <div className="closer-intro">
          <span className="eyebrow reveal" data-reveal="">
            TAKE A SECOND LOOK
          </span>
          <RevealLines>
            Look
            <i>closer.</i>
          </RevealLines>
          <p className="reveal reveal-late" data-reveal="">
            You do not need the right words to begin. Start with a question.
          </p>
          <Link href="/gallery" className="underlined-link">
            Try it in the gallery <ArrowUpRight size={18} />
          </Link>
        </div>
        <div className="detail-visual reveal reveal-image" data-reveal="">
          <div className="detail-image-window">
            {layers.map((src) => {
              const current = detail.image === src;
              const view = current ? detail : { scale: 1, x: 0, y: 0 };
              return (
                <img
                  key={src}
                  src={src}
                  alt={current ? detail.alt : ""}
                  aria-hidden={!current}
                  className={current ? "is-active" : undefined}
                  width={1200}
                  height={1500}
                  loading="lazy"
                  style={
                    {
                      "--detail-scale": view.scale,
                      "--detail-x": `${view.x}%`,
                      "--detail-y": `${view.y}%`,
                    } as CSSProperties
                  }
                />
              );
            })}
            <span className="detail-reticle" aria-hidden="true">
              <Plus size={20} />
            </span>
          </div>
          <div className="detail-visual-footer">
            <span>PORTRAIT DISPLAY</span>
            <span>FROM THE GALLERY MODEL</span>
          </div>
        </div>
        <div className="detail-reader">
          <div
            className="detail-buttons"
            role="group"
            aria-label="Choose a way to look"
          >
            {details.map((item, index) => (
              <button
                key={item.title}
                type="button"
                aria-pressed={active === index}
                onClick={() => setActive(index)}
              >
                <span>0{index + 1}</span>
                {item.title}
                <Plus size={14} />
              </button>
            ))}
          </div>
          <div className="detail-notes">
            {details.map((item, index) => (
              <div
                key={item.title}
                className={`detail-note${active === index ? " is-active" : ""}`}
                aria-hidden={active !== index}
              >
                <span className="detail-note-index">0{index + 1}</span>
                <h3>{item.heading}</h3>
                <p>{item.text}</p>
              </div>
            ))}
          </div>
          <p className="sr-only" aria-live="polite">
            {`${detail.title}: ${detail.heading}`}
          </p>
          <p className="detail-source-note">
            Rendered from the team’s 3D gallery. Exhibit identification and
            historical context are being verified.
          </p>
        </div>
      </div>
    </section>
  );
}
