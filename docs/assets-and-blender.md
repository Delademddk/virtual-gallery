# Assets and Blender

Where every asset lives, which ones the website actually uses, and how to add or export new ones. Checked against the code on 9 December 2026.

Anything in `public/` is served at the site root: `public/images/gallery-interior.jpg` becomes `/images/gallery-interior.jpg`. It can also be downloaded by anyone once the site is deployed.

## 1. Asset inventory

### Connected to the website

| Asset | Location | Used by |
| --- | --- | --- |
| Final gallery room (13.7 MB, meshopt-compressed) | Hosted: `ASSETS.gallery`, from `src/lib/hostedAssets.json` | Preloaded from the root layout and used by `/gallery` |
| 15 paintings | `public/images/paintings/*.jpg` | `/gallery` walls and information panels |
| Skybox panorama (4096 × 2048) | `public/environments/skybox/rural_asphalt_road_4k.jpg` | `/gallery` background through the skylights |
| Hero photograph | `public/images/gallery-entrance-current.jpg` | Homepage hero |
| Artifact renders | `public/images/artifacts/{golden-stool,kora,akuaba,gye-nyame}.jpg` | Homepage collection cards and theme images |
| Portrait renders | `public/images/exhibit-portrait.jpg`, `exhibit-portrait-context.jpg` | Homepage "Look closer" |
| Room render | `public/images/gallery-interior.jpg` | Homepage "Beyond the frame" |
| 14 audio guides, cleaned and levelled | `public/audio/narration-levelled/*.m4a` | Exhibit view (Play), matched by exhibit id in `src/data/exhibits.ts` |
| Mansa Musa audio guide with music (approved 17 Dec 2026) | `public/audio/narration-with-music/mansa-musa.m4a` | Exhibit view (Play); credit shown under the player |
| Background music (5.7 MB MP3, 256 kbps) | `public/audio/aexbeats-safe_free-afro-beat-485507.mp3` | `/gallery`, via `LOCAL_ASSETS.galleryMusic` |
| Wordmark font | `public/fonts/bodoni-moda-600.ttf` | Loaded in `app/layout.tsx` |

> `public/images/artifacts/` and `public/images/gallery-entrance-current.jpg` are **not yet committed to git**. Commit them with the code that uses them, or the homepage will show broken images for everyone else.

### In the repository but NOT connected

| Asset | Location | Status |
| --- | --- | --- |
| Earlier gallery room export | `public/models/gallery.glb` | Retained on disk but not referenced by the active runtime |
| 14 standalone artifact exports | `public/models/vg_artifacts/*.glb` | Retained on disk but not referenced by the active runtime; the displayed artifacts are embedded in the hosted room |
| Baked lightmaps `BAKE1–8.png`, `BAKE_FLOOR.png` | `public/textures/lightmaps/` | Waiting for a matching export, see [section 6](#6-baked-lighting-lightmaps) |
| 8 original narrations | `public/audio/narration/*.m4a` | Kept unchanged as the masters; the gallery plays the edited copies (see [Audio guides](#audio-guides)) |
| Music bed source for audio guides | `assets/audio-source/music/freesound-360903-indigo-cloud-evolving-drone.mp3` | Source file only (not served); mixed into the Mansa Musa guide |
| 8 Blender source files for artifacts | `public/models/vg_artifacts/*.blend` | Source files only |
| `Ghana_Virtual_Gallery_V1.blend`, `BlenderPractice.blend`, `BlenderPractice.blend1` | `public/models/` | Source or practice files |
| `demo.txt`, `second_demo.txt`, `second_demo copy.txt` | `public/models/` | Git practice files from early commits |
| `study-01.svg` … `study-04.svg` | `public/studies/` | Old geometric placeholders, no longer referenced |
| `gallery-poster.svg` | `public/` | Only used by the unused `IntroScene.tsx` |
| `file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg` | `public/` | Next.js starter files |

Empty placeholder folders (only `.gitkeep`): `public/artworks/`, `public/environments/cubemap/`, `public/models/building/`, `public/models/exhibits/`, `public/textures/materials/`, and everything under `assets/`.

**Team decision needed (To be confirmed):** whether to move `.blend` sources out of `public/`, for example into the existing `assets/blender/`, and whether to delete the demo and starter files. They are publicly downloadable from a deployed site and add weight to every clone. Nothing has been moved, because moving files is a team decision.

### Audio

The background track `public/audio/aexbeats-safe_free-afro-beat-485507.mp3` is loaded through `LOCAL_ASSETS.galleryMusic`.

- **Origin:** Amankwah Lois Nana Ekua added it to the `Lois-Member-8` branch (commit `b7d2a8f`, 8 Dec 2026). It was copied from that branch on its own, without merging the branch.
- **Licence:** where the track came from and its licence are **To be confirmed**.
- **To replace it:** keep the same file name, or change `galleryMusic` in `src/lib/assets.ts`. Keep tracks short and compressed; this one is 5.7 MB.
- **Planned, not built:** a volume or mute control.

### Audio guides

The fifteen narrations in `public/audio/narration/` (from the `Lois-Member-8` branch: eight integrated on 16 Dec 2026, the other seven, recorded 19 Dec, on 22 Dec) are the **originals** and are never modified. Every painting now has a guide. Each file is named after its exhibit's history file and attached by exhibit id in `src/data/exhibits.ts`; the team's filenames were matched by listening to (transcribing) each recording, not by name alone. `scripts/process-narration.mjs` makes edited copies (it needs ffmpeg; see the comment at the top of the script):

- `node scripts/process-narration.mjs level [id ...]` writes cleaned, evenly levelled copies to `public/audio/narration-levelled/`, which is what the gallery plays for fourteen guides. Give the ids of new or changed recordings only (e.g. `level maasai-warriors`), so approved files and their asset versions stay unchanged. The processing: a steep 80 Hz high-pass for room rumble, 6 dB of noise reduction, one fixed gain per file to −18 LUFS, and a peak limiter at −1.5 dBTP that touches under 2% of each of the first eight recordings and 3–6% of the seven added on 22 Dec (their peaks are higher). Before levelling the first eight ranged from −36.9 to −28.1 LUFS, the later seven from −30.9 to −24.2 LUFS.
- `node scripts/process-narration.mjs sample <id> <music-file> <output-folder> [music-start-seconds]` builds a review pair for one exhibit: narration only, and the same narration over a ducked music bed, at the same voice level. Once a mix is approved, copy `<id>-with-music.m4a` to `public/audio/narration-with-music/<id>.m4a` and add the exhibit and its music credit to `withMusic` in `src/data/exhibits.ts`.
- The approved Mansa Musa mix was made with `sample mansa-musa assets/audio-source/music/freesound-360903-indigo-cloud-evolving-drone.mp3 <folder> 10`: 1.5 s music lead-in, 3 s fade-out, voice a median 29 dB above the music while speaking and 20 dB in pauses.

The first eight play at the same voice level (−15.0 to −15.3 LUFS as heard through two speakers; the files are mono at −18 LUFS). The seven added on 22 Dec come out 0.4–1.1 LU quieter (mono −18.4 to −19.1 LUFS), because the limiter takes a little more off their peaks; a difference of about 1 LU is at the edge of what listeners notice. They are also the cleanest recordings: background noise around −70 dBFS, against −56 to −64 dBFS for the first eight.

**Known limitation: *African Mask*.** Its background between phrases sits only 23 dB under the voice, on headphones and on phone speakers alike (the noise is in the voice's own range), against 31–40 dB for the other guides. Stronger noise reduction would colour the voice. The team accepted the levelled version as it is (17 Dec 2026); a re-recording in a quieter room would improve it later. *Slave Trade Memorial* was also recorded quietly but measures 31 dB, in line with most guides.

**Music under the narration (17 Dec 2026).** Only CC0 or CC BY music whose creator holds the rights is used. Where no culturally appropriate track could be verified, a guide gets a neutral bed or narration alone; the origin of an object is never guessed from its appearance.

| Exhibit | Music | Status |
| --- | --- | --- |
| Mansa Musa | Neutral bed: "Evolving Drone" (Freesound 360903), see [section 7](#7-attribution-and-licences) | Approved and connected |
| The other seven of the first eight | None: narration only, levelled | Approved as they are |
| The seven added on 22 Dec 2026 | None: narration only, levelled (same process) | Integrated; not yet reviewed by ear by the team |

**Transcripts.** None are published. Machine (speech-to-text) drafts of the seven new recordings were used only to confirm each recording's exhibit; they contain recognition errors ("Itopian", "Cuba Claude Textile") and stay out of the site until someone corrects them against the recording. Add a corrected one as `transcript` in `src/data/exhibits.ts`.

Searched for a kora or other Mande instrumental for Mansa Musa (Freesound, Wikimedia Commons, Internet Archive, ccMixter, Free Music Archive). None qualified:

| Candidate | Licence | Why not used |
| --- | --- | --- |
| Freesound 585284 "Kora.wav" (nome_diva, with Ronan Malléjac) | CC0 | Sparse low thumps and very wide dynamics; not a calm melodic piece |
| Freesound 135811 (reinsamba), 434606 (JohnLaVine333), 262580 (ofxartem), 360325 (1frabass) | CC0 / CC0 / CC0 / CC BY 4.0 | Street, subway or park recordings of unnamed performers, so the recordist cannot licence the performance; 262580 also has vocals |
| Free Music Archive: Portland Kora Project; PLAVO "Kora"; Andrew Oliver Kora Band "Kaira" | CC BY-NC-ND / CC BY-NC-SA / none shown | Not CC0 or CC BY |
| ccMixter kora-tagged CC BY tracks (VJ_Memes) | CC BY 3.0 | Celtic and music-box remixes; not culturally appropriate |

## 2. How to add or replace an exhibit

### Add a 3D artifact

Since 8 December 2026 the artifacts are part of the hosted room model (`ASSETS.gallery`), not separate files placed by code. The site does not load standalone artifact GLBs.

1. Add the object to the Blender gallery source with a clear, stable object name, e.g. `my_object`. Keep the established object names and transforms.
2. Publish a new versioned combined gallery GLB and update `src/lib/hostedAssets.json` (see [section 4](#4-blender-export-rules) and [ci-cd.md](ci-cd.md#3d-asset-delivery)). Keep the existing file in use until the new hosted model is verified.
3. To make it an exhibit visitors can open, add it to `artifactExhibits` in `src/data/exhibits.ts` with a regular expression matching its object name, e.g. `["my-object", "My object", /^my_object\d*$/]`. Three.js removes dots from names, so `my_object.001` becomes `my_object001`; `\d*` covers those parts.
4. Optionally add a static render as the fourth value (`/images/...jpg`). It is the fallback when 3D cannot load, and adds a "Photo" toggle.
5. Run the navigation tests and walk the room: the object should block movement, highlight on hover and open in the exhibit view, and spawn and tour routes should still work.

To make the object a tour stop, add an entry to `definitions` in `src/components/three/controls/tourStops.ts` with its Blender node name (`node: "<name>"`) and a clear viewing `position`.

### Exhibit text, sources and audio guides

Every exhibit visitors can open is listed in `src/data/exhibits.ts`. The exhibit view shows **only fields that exist**; it never fills gaps.

- **Painting text** lives in `public/arts-history/<file>.txt`: the title on the first line, then one paragraph per line. The first paragraph is the introduction, the second the Overview tab, and the rest the History tab. It is loaded when the exhibit is opened.
- **Artifacts** have no text yet and show "Research in progress".
- **Cultural origin and date** (`origin`, `period`): add them only when verified. They appear above the tabs.
- **Credits and sources** (`credits`): replace the "not yet recorded" entries as sources are confirmed.
- **Audio guide** (`audio`): add `{ src: "/audio/<file>.mp3", transcript: "…", credit: "…" }`. Without it the view shows "Audio guide coming soon". The recording loads only when the visitor presses Play.

### Add or replace a painting

1. Add `Title.jpg` to `public/images/paintings/`. The file name becomes the displayed title.
2. Add `"Title"` to `paintingTitles` in `src/data/galleryExhibits.ts`.
3. There are exactly **15 wall mounts** (`mounts` in `GalleryExhibits.tsx`). A 16th painting needs a new mount, a wall position with x/y/z and rotation. Otherwise it will not appear correctly.

To replace an image, overwrite the file and keep the same name.

### Homepage images

Homepage images are ordinary JPEGs referenced directly in components and `src/data/studies.ts`. Keep them under about 300 KB where possible.

## 3. Naming, scale, orientation and position

| Rule | Why |
| --- | --- |
| Keep wall and door object names starting with `Wall_`, `Partition_`, `Arch_Main`, `Arch_Front`, `Main_Door`, `Rear_Door` (or the existing `Rear_Boor`) or `Window_` | Only these names get exact collision. Others are treated as boxes. |
| Keep the floor object named `Gallery_Floor`, with its top at y = 0 | Sets the walkable area and floor height |
| Keep the floor about 36 × 16 units, centred on the origin | Map, mounts, tour positions and spawn assume this layout |
| Keep `African_bust`, `golden_stool`, `Oware_board`, `zulu_pot`, `kora` and `Gye_Nyame` names | Tour stops look these up |
| Keep the entrance area near `[0, 6]` (x, z) clear | Visitors start there |
| Preserve embedded artifact scale, origin and transforms | The combined GLB is displayed directly; the web app does not recenter standalone objects |

Real-world size of one unit (e.g. 1 unit = 1 metre): **To be confirmed** by the modelling team.

## 4. Blender export rules

- Export **glTF Binary (`.glb`)** with Blender's built-in glTF exporter, **+Y Up** (default), with normals, UVs and materials.
- Apply transforms before export if an object appears rotated or scaled unexpectedly.
- The hosted room was exported with Blender glTF exporter v5.2.41. To update the hosted room, upload the new file under a new, versioned name to the hosting bucket (**access details To be confirmed**), then change `src/lib/hostedAssets.json` in a pull request ([ci-cd.md](ci-cd.md#3d-asset-delivery)). Never overwrite the published file. **Uploading a `.blend` does not update the website.**
- Keep files small. The room is 13.7 MB after meshopt compression (68 MB before). Prefer reasonable texture sizes, and test load time on a phone.
- Lights: export with **Punctual Lights** enabled. Point and spot lights come through; area lights do not exist in glTF and are dropped. The browser multiplies every Blender light by one factor (`blender.intensityScale` in `src/components/three/lighting/lightingConfig.ts`), so keep relative strengths in Blender meaningful and tell the web team before changing them.
- **Aim track spots at the artwork in Blender.** The current `Spot_Back_*` and `Spot_Front_*` point straight down at the floor; the website aims each one at a painting until a corrected export arrives (`blender.aims`, by light name — keep the names).
- Light fixtures have no emissive material, so their lenses cannot glow. To make fixtures read as light sources, give the lens or diffuser faces a separate material with an Emission colour.
- Glass with transmission is excluded from shadow casting automatically, and is drawn as simple transparent glass in the browser for speed.

### Artifact materials

Status: **Complete, for team review** (9 December 2026). Every artifact except the textured portrait bust has a finish; colours marked as interpretations below need team confirmation.

- Most artifacts (figures, nkisi, akuaba, kora, Zulu pot) are coloured with **vertex colours** and have **no UV maps**, so image textures cannot be applied without unwrapping in Blender.
- `src/components/three/materials/artifactFinishes.ts` adds wood, clay and metal surface detail in the shader instead, sized in metres from each object's own position. It keeps the existing colours, needs no UVs or downloads, and bakes no shadows or highlights.
- **Library** (`FINISHES`): wood, dark wood, gourd, clay, polished metal (gold and brass, colour kept), iron, paint. Vertex-coloured models are classified part by part from their stored colour: reds, whites and yellows become paint, the nkisi's grey nails iron, browns the artifact's base material.
- **Red palette (material colours):** brick red `#9a3b2c` on the nkisi skirts (was coral `#d26058`), deep oxblood `#5c1f1e` on the ancestor figures' collar band, terracotta `#b5532f` reserved. Only parts that were already red change. **Artistic interpretations.**
- **Missing materials in the export:** both drums, one part of the Asantewa stool, the pedestals, the West platform and the painting panels. The loader shows these as white, fully metallic, fully rough (dull grey metal). Drums and stool get **interpreted** wood colours; pedestals matte warm white (see `pedestals` in the lighting config). Painting panels are unchanged.
- **Needs Blender:** re-export the Asantewa stool with its wood texture; give the drums, pedestals and panels real materials; optionally a separate material slot for drum heads and the kora's soundboard.

### Display panels

The square panels behind the paintings are `Cube.008`–`Cube.019`. They were exported **without a material** (they showed as grey or dark slate rough metal) and now have a matte warm finish (`src/components/three/materials/mounts.ts`).

Two boards are **removed** from the room by the website (`REMOVED_BOARDS`, 9 December 2026), together with their colliders; the partition wall and its collision remain:

- `Cube.010`, partition west face: a 25 cm slab whose front face covered the painting **Portrait of Queen Nzinga**, so it showed as a blank board. The painting is now visible on the partition.
- `Cube.009`, partition east face: an empty board.

In Blender: delete both boards from the source so a future export does not bring them back (the website removes them by name either way).

## 5. Skybox and textures

- Skybox: a regular sRGB JPEG equirectangular panorama. Replace the file at the same path to change it. HDR files are not supported by the current loader.
- `public/environments/cubemap/` and `public/textures/materials/` are empty. Cube-map reflections are planned, not built.

## 6. Baked lighting (lightmaps)

The PNGs in `public/textures/lightmaps/` **cannot be connected yet.** The site needs a model exported with a second UV set (`TEXCOORD_1`) and a table matching each bake image to its mesh. Three.js does not apply Blender bake images automatically.

The full checklist for the modelling team is in **[blender-lightmap-handoff.md](blender-lightmap-handoff.md)**.

## 7. Attribution and licences

| Asset | Source / licence |
| --- | --- |
| Bodoni Moda font | SIL Open Font License 1.1. Licence file: `public/fonts/Bodoni-Moda-OFL.txt` |
| Gallery room and artifact models | Made by the project team (individual authors **To be confirmed**) |
| 15 painting images | **To be confirmed.** Many show real artworks, places and people. Source, photographer and licence must be recorded before public release. |
| Skybox `rural_asphalt_road_4k.jpg` | **To be confirmed** (source and licence not recorded) |
| Background music `aexbeats-safe_free-afro-beat-485507.mp3` | Added by Amankwah Lois Nana Ekua; original source and licence **To be confirmed** |
| Audio guide music bed `freesound-360903-indigo-cloud-evolving-drone.mp3` (in the Mansa Musa guide) | "Evolving Drone" by indigo.cloud, <https://freesound.org/people/indigo.cloud/sounds/360903/>, **CC0 1.0** (public domain dedication; no attribution required). The creator describes it as their own sustained chord made for a sample pack. File is the Freesound high-quality MP3 preview. Credit shown under the Mansa Musa player: *Music: "Evolving Drone" by indigo.cloud (Freesound), CC0.* |
| Homepage renders | Rendered from the team's models (renderer script was not committed) |

Rules for the team:

- Record the source URL, author and licence for every third-party image, model or sound **in the same pull request** that adds it, e.g. in a table here.
- Do not invent provenance or historical descriptions. Current labels are placeholders and say so in the interface.
- Record AI assistance as required by the course brief.
