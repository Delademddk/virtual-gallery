import { versioned } from "@/lib/assets";
import { paintings } from "./galleryExhibits";

/**
 * Every exhibit a visitor can open in the gallery.
 *
 * Rules for this file:
 * - Only record what the team has written or verified. Leave a field out
 *   rather than guessing; the exhibit view hides fields that are missing.
 * - `historyFile` names a text file in public/arts-history/ (title on the
 *   first line, then one paragraph per line). It is loaded when the exhibit
 *   is opened.
 * - `audio` is optional. Without it the view shows "Audio guide coming soon".
 *   Add `transcript` only when the team has supplied one for that recording.
 */
export type ExhibitAudio = {
  src: string;
  transcript?: string;
  credit?: string;
  /**
   * The recording already contains music (an approved mix). The gallery's
   * background music then stops while it plays, so two pieces never overlap.
   */
  musicBed?: boolean;
};

export type Exhibit = {
  id: string;
  kind: "painting" | "artifact";
  title: string;
  /** Painting image, or a static render of an artifact (3D fallback). */
  image?: string;
  imageAlt?: string;
  /** Artifacts: matches object names in the hosted gallery model. */
  node?: RegExp;
  historyFile?: string;
  origin?: string;
  period?: string;
  audio?: ExhibitAudio;
  credits: { label: string; value: string; pending?: boolean }[];
};

const historyFiles = [
  "african-mask",
  "battle-of-adwa-1896",
  "benin-brass-plaque",
  "cave-painting-from-tassili-najjer",
  "dr-kwame-nkrumah",
  "great-mosque-of-timbuktu",
  "great-pyramid-of-giza",
  "kuba-cloth-textile",
  "lalibela-rock-hewn-churches",
  "maasai-warriors",
  "mansa-musa",
  "ndebele-painted-houses",
  "nelson-mandela",
  "portrait-of-queen-nzinga",
  "slave-trade-memorial",
];

// Titles as written in the team's arts-history files.
const historyTitles = [
  "African Mask",
  "Battle of Adwa (1896)",
  "Benin Brass Plaque",
  "Cave Painting from Tassili n'Ajjer",
  "Dr Kwame Nkrumah",
  "Great Mosque of Timbuktu",
  "Great Pyramid of Giza",
  "Kuba Cloth Textile",
  "Lalibela Rock-Hewn Churches",
  "Maasai Warriors",
  "Mansa Musa",
  "Ndebele Painted Houses",
  "Nelson Mandela",
  "Portrait of Queen Nzinga",
  "Slave Trade Memorial",
];

/**
 * Narrations from the Lois-Member-8 branch (eight integrated on 16 Dec 2026, the
 * other seven, recorded 19 Dec, on 22 Dec; every painting now has one). The originals are kept unchanged in
 * public/audio/narration/; visitors hear the cleaned, evenly levelled copies in
 * public/audio/narration-levelled/ (made by scripts/process-narration.mjs).
 * Guides listed in `withMusic` play the approved mix with a music bed instead,
 * from public/audio/narration-with-music/, and carry the music credit.
 * Keyed by exhibit id; each file is named after that exhibit's history file,
 * and a recording is only attached when the two still agree.
 * No transcripts have been supplied yet.
 */
const narrations: Record<string, string> = {
  "painting-1": "african-mask",
  "painting-2": "battle-of-adwa-1896",
  "painting-3": "benin-brass-plaque",
  "painting-4": "cave-painting-from-tassili-najjer",
  "painting-5": "dr-kwame-nkrumah",
  "painting-6": "great-mosque-of-timbuktu",
  "painting-7": "great-pyramid-of-giza",
  "painting-8": "kuba-cloth-textile",
  "painting-9": "lalibela-rock-hewn-churches",
  "painting-10": "maasai-warriors",
  "painting-11": "mansa-musa",
  "painting-12": "ndebele-painted-houses",
  "painting-13": "nelson-mandela",
  "painting-14": "portrait-of-queen-nzinga",
  "painting-15": "slave-trade-memorial",
};
const narrationCredit = "Recording supplied by the AZANIA team. Narrator not yet credited.";
const withMusic: Record<string, string> = {
  "mansa-musa": "Music: “Evolving Drone” by indigo.cloud (Freesound), CC0.",
};

function narrationFor(id: string, historyFile: string | undefined): ExhibitAudio | undefined {
  const file = narrations[id];
  if (!file) return undefined;
  if (file !== historyFile) {
    if (process.env.NODE_ENV !== "production") {
      console.error(`Narration "${file}" no longer matches exhibit ${id} (${historyFile}); not attached.`);
    }
    return undefined;
  }
  const music = withMusic[file];
  if (music)
    return {
      src: versioned(`/audio/narration-with-music/${file}.m4a`),
      credit: `${narrationCredit} ${music}`,
      musicBed: true,
    };
  return { src: versioned(`/audio/narration-levelled/${file}.m4a`), credit: narrationCredit };
}

const paintingExhibits: Exhibit[] = paintings.map((painting, index) => ({
  id: painting.id,
  audio: narrationFor(painting.id, historyFiles[index]),
  kind: "painting",
  title: historyTitles[index] ?? painting.title,
  image: painting.image,
  imageAlt: historyTitles[index] ?? painting.title,
  historyFile: historyFiles[index],
  credits: [
    {
      label: "Image",
      value: "Uploaded by the project team. Original artist, date and licence are not yet recorded.",
      pending: true,
    },
    {
      label: "Text",
      value: "AZANIA team research (arts-history). Sources are not yet listed.",
      pending: true,
    },
  ],
}));

const modelCredit = {
  label: "3D model",
  value: "AZANIA project team, from the gallery model.",
};
const sourcesPending = {
  label: "Historical sources",
  value: "None recorded yet.",
  pending: true,
};

/** Artifacts embedded in the hosted gallery model (object names verified 8 Dec 2026). */
const artifactExhibits: Exhibit[] = [
  ["golden-stool", "Golden stool", /^golden_stool$/, "/images/artifacts/golden-stool.jpg"],
  ["asantewaa-stool", "Asantewaa stool", /^ex1_asantewa_stool$/],
  ["kora", "Kora", /^kora$/, "/images/artifacts/kora.jpg"],
  ["akuaba-doll", "Akuaba doll", /^akuaba_doll\d*$/, "/images/artifacts/akuaba.jpg"],
  ["ancestor-figure", "Ancestor figure", /^ancestor_figyre\d*$/],
  ["nkisi-figure", "Nkisi figure", /^nkisi\d*$/],
  ["fontonfrom-drum", "Fontonfrom drum", /^drum_body\d*$/],
  ["linguist-staff", "Linguist staff", /^staff_base\d*$/],
  ["goldweights", "Goldweights", /^gold_weights$/],
  ["oware-board", "Oware board", /^Oware_board$/],
  ["zulu-pot", "Zulu ukhamba pot", /^zulu_pot$/],
  ["kuduo", "Kuduo", /^kuduo_body$/],
  ["portrait-bust", "Portrait bust", /^African_bust$/, "/images/exhibit-portrait.jpg"],
].map(([id, title, node, image]) => ({
  id: id as string,
  kind: "artifact" as const,
  title: title as string,
  node: node as RegExp,
  image: image as string | undefined,
  imageAlt: image ? `${title}, rendered from the gallery model` : undefined,
  credits: [modelCredit, sourcesPending],
}));

export const exhibits: Exhibit[] = [...paintingExhibits, ...artifactExhibits];

export function findExhibit(id: string) {
  return exhibits.find((item) => item.id === id);
}

/** URL of an exhibit's arts-history text (also saved by the offline download). */
export function exhibitTextUrl(file: string) {
  return versioned(`/arts-history/${file}.txt`);
}

/** Parsed text of an arts-history file. */
export type ExhibitText = { title: string; paragraphs: string[] };

const textCache = new Map<string, Promise<ExhibitText>>();

export function loadExhibitText(file: string): Promise<ExhibitText> {
  let pending = textCache.get(file);
  if (!pending) {
    pending = fetch(exhibitTextUrl(file))
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.text();
      })
      .then((raw) => {
        const lines = raw
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean);
        return { title: lines[0] ?? "", paragraphs: lines.slice(1) };
      });
    // A failed request is not cached, so "Try again" can refetch it.
    pending.catch(() => textCache.delete(file));
    textCache.set(file, pending);
  }
  return pending;
}
