"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowUpRight, X } from "lucide-react";
import { studies, type Study } from "@/src/data/studies";

export default function StudyCollection() {
  const [selected, setSelected] = useState<Study | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (selected) dialog.current?.showModal();
  }, [selected]);
  return (
    <>
      <div className="collection-meta reveal" data-reveal="" aria-hidden="true">
        <span>SELECT AN ARTIFACT TO LOOK CLOSER</span>
        <span>FOUR ARTIFACTS / ONE SPACE</span>
      </div>
      <div className="study-grid reveal-stagger" data-reveal="">
        {studies.map((study, index) => (
          <button
            className="study-card"
            key={study.id}
            style={{ "--i": index } as CSSProperties}
            onClick={() => setSelected(study)}
          >
            <div className={`study-image study-image-${index}`}>
              <img
                src={study.image}
                alt={`Gallery artifact: ${study.title}`}
                loading="lazy"
              />
              <span className="study-open">
                <ArrowUpRight size={22} />
              </span>
            </div>
            <div className="study-caption">
              <span className="study-number">0{index + 1}</span>
              <div>
                <h3>{study.title}</h3>
                <span>{study.category}</span>
              </div>
            </div>
          </button>
        ))}
      </div>
      <p className="collection-note">
        Artifacts from the gallery collection. Historical descriptions and
        credits are being curated.
      </p>
      <dialog
        ref={dialog}
        className="exhibit-dialog"
        aria-label="Artwork preview"
        onClose={() => setSelected(null)}
        onClick={(event) => {
          if (event.target === dialog.current) dialog.current.close();
        }}
      >
        {selected && (
          <>
            <button
              className="dialog-close"
              aria-label="Close artwork preview"
              onClick={() => dialog.current?.close()}
            >
              <X size={22} />
            </button>
            <img src={selected.image} alt={selected.title} />
            <div className="dialog-copy">
              <span className="eyebrow">GALLERY ARTIFACT</span>
              <h2>{selected.title}</h2>
              <p>{selected.description}</p>
              <span className="credit">
                Artifact model preview / AZANIA project
              </span>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
