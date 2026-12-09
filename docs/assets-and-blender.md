# Assets and Blender

Where every asset lives, which ones the website actually uses, and how to add or export new ones. Checked against the code on 9 December 2026.

Anything in `public/` is served at the site root: `public/images/gallery-interior.jpg` becomes `/images/gallery-interior.jpg`. It can also be downloaded by anyone once the site is deployed.

## 1. Asset inventory

### Connected to the website

| Asset | Location | Used by |
| --- | --- | --- |
| Final gallery room (68 MB) | Hosted: `ASSETS.gallery` in `src/lib/assets.ts` | Preloaded from the root layout and used by `/gallery` |
| 15 paintings | `public/images/paintings/*.jpg` | `/gallery` walls and information panels |
| Skybox panorama (4096 × 2048) | `public/environments/skybox/rural_asphalt_road_4k.jpg` | `/gallery` background through the skylights |
| Hero photograph | `public/images/gallery-entrance-current.jpg` | Homepage hero |
| Artifact renders | `public/images/artifacts/{golden-stool,kora,akuaba,gye-nyame}.jpg` | Homepage collection cards and theme images |
| Portrait renders | `public/images/exhibit-portrait.jpg`, `exhibit-portrait-context.jpg` | Homepage "Look closer" |
| Room render | `public/images/gallery-interior.jpg` | Homepage "Beyond the frame" |
| Background music (5.7 MB MP3, 256 kbps) | `public/audio/aexbeats-safe_free-afro-beat-485507.mp3` | `/gallery`, via `LOCAL_ASSETS.galleryMusic` |
| Wordmark font | `public/fonts/bodoni-moda-600.ttf` | Loaded in `app/layout.tsx` |

> `public/images/artifacts/` and `public/images/gallery-entrance-current.jpg` are **not yet committed to git**. Commit them with the code that uses them, or the homepage will show broken images for everyone else.

### In the repository but NOT connected

| Asset | Location | Status |
| --- | --- | --- |
| Earlier gallery room export | `public/models/gallery.glb` | Retained on disk but not referenced by the active runtime |
| 14 standalone artifact exports | `public/models/vg_artifacts/*.glb` | Retained on disk but not referenced by the active runtime; the displayed artifacts are embedded in the hosted room |
| Baked lightmaps `BAKE1–8.png`, `BAKE_FLOOR.png` | `public/textures/lightmaps/` | Waiting for a matching export, see [section 6](#6-baked-lighting-lightmaps) |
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
- **Planned, not built:** audio guides, transcripts and a volume or mute control.

## 2. How to add or replace an exhibit

### Add a 3D artifact

Since 8 December 2026 the artifacts are part of the hosted room model (`ASSETS.gallery`), not separate files placed by code. The site does not load standalone artifact GLBs.

1. Add the object to the Blender gallery source with a clear, stable object name, e.g. `my_object`. Keep the established object names and transforms.
2. Publish a new versioned combined gallery GLB and update `ASSETS.gallery` (see [section 4](#4-blender-export-rules)). Keep the existing file in use until the new hosted model is verified.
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
- The hosted room was exported with Blender glTF exporter v5.2.41. To update the hosted room, upload the new file to the hosting bucket (**access details To be confirmed**) or change `ASSETS.gallery`. **Uploading a `.blend` does not update the website.**
- Keep files small. The room is already 68 MB. Prefer reasonable texture sizes, and test load time on a phone.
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
| Homepage renders | Rendered from the team's models (renderer script was not committed) |

Rules for the team:

- Record the source URL, author and licence for every third-party image, model or sound **in the same pull request** that adds it, e.g. in a table here.
- Do not invent provenance or historical descriptions. Current labels are placeholders and say so in the interface.
- Record AI assistance as required by the course brief.
