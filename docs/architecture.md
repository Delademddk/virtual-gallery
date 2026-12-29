# Architecture

How the AZANIA site is put together. All file paths are relative to the repository root. Facts here were checked against the code on 8 December 2026.

## 1. Routes

| URL | Route file | Main component |
| --- | --- | --- |
| `/` | `app/page.tsx` | Composes the homepage sections (server component) |
| `/gallery` | `app/gallery/page.tsx` | `src/components/gallery/GalleryPreview.tsx` (client component) |

`app/layout.tsx` loads the Bodoni Moda font and `app/globals.css`, which holds **all** styles for both routes. `src/app/` contains only empty placeholder folders; the real routes live in `app/`.

Import aliases (`tsconfig.json`): `@/…` points to the repository root, and `@/lib/…` points to `src/lib/…`.

## 2. Homepage

`app/page.tsx` renders the header, then these sections in order:

| Section | Component | Notes |
| --- | --- | --- |
| Hero | `src/components/layout/Intro.tsx` | Static gallery photograph (`public/images/gallery-entrance-current.jpg`). No WebGL. |
| 01 Collection | `MotionSection` + `src/components/gallery/StudyCollection.tsx` | Four artifact cards from `src/data/studies.ts`. Clicking one opens a `<dialog>` preview. |
| Ribbon | `MotionRibbon.tsx` | Decorative scrolling type |
| 02 Curatorial directions | `CollectionThemes.tsx` | Accessible tabs (arrow keys, Home and End) |
| 03 The idea | `MotionStory.tsx` | Statement text |
| 04 Look closer | `CloserLook.tsx` | Three views of the portrait bust render |
| 05 The space | in `app/page.tsx` | Image link to `/gallery` |
| 06 Your visit | `VisitGuide.tsx` | Steps and FAQ (native `<details>`) |
| 07 Invitation | `AdmissionFinale.tsx` | Decorative gallery passes and the Enter button |
| Footer | `SiteFooter.tsx` | |

The homepage loads **no 3D scene**. Its pictures of the gallery are pre-rendered images. Animation is described in [design-and-animation.md](design-and-animation.md).

> `src/components/three/IntroScene.tsx` and `RibbonSculpture.tsx` belonged to an earlier animated homepage opening. **No page uses them now.** They are kept for reference until the team decides whether to delete them.

## 3. Gallery page structure

`GalleryPreview.tsx` owns all gallery state (entered, walking, paused, map, tour, help, selected painting) and renders:

1. **Welcome screen**: title, Enter button and loading status. Enter stays disabled until the scene reports ready.
2. **3D canvas**: `GalleryScene`, loaded with `next/dynamic` and `ssr: false` because WebGL only exists in the browser.
3. **Header** (after entering): Map, Tour, Help, Pause and Leave.
4. **Overlays**: walk hint, joystick, pause menu, map, tour bar, help panel and painting panel.

The canvas renders continuously (`frameloop="always"`) only while loading, walking, touring or jumping. While paused or while a panel is open it switches to `"demand"` and stops redrawing.

## 4. How the 3D model loads

```text
GalleryScene (Canvas, lights, Suspense, error boundary)
├── GalleryEnvironment   skybox (optional; failure is ignored)
├── SceneContents
│   ├── GalleryModel     room: shared blob URL from the gallery asset manager
│   └── GalleryExhibits  15 painting image planes; artifacts stay embedded in the room
└── FirstPerson          camera, input, collision, map/tour data, then reports "ready"
```

### Room model: application-wide preload and persistent cache

URLs are defined in `src/lib/assets.ts`; hosted files are recorded with their size and ETag in `src/lib/hostedAssets.json` (checked by `npm run check:hosted-assets`, see [ci-cd.md](ci-cd.md#3d-asset-delivery)):

| Constant | Value | Notes |
| --- | --- | --- |
| `ASSETS.gallery` | `https://assets.randgfoods.com/assets/models/Virtual_Gallery_Final.meshopt-b7c4fae2f0.glb` (from `hostedAssets.json`) | The single authorized hosted room model: the meshopt-compressed room (13,725,092 bytes, live since 22 Dec 2026). The previous uncompressed file (`models/gallery/Virtual_Gallery_Final.glb`, 68 MB) stays on the host for rollback. Automated tests build with `NEXT_PUBLIC_GALLERY_MODEL_URL=/models/gallery.glb` instead (a 219 KB fixture); never set it for a deployment |

`GalleryAssetPreloader` starts the download from the root layout, regardless of the
current route. `GalleryAssetManager` deduplicates concurrent consumers, streams byte
progress, keeps one stable object URL for the browser session, and stores the complete
GLB for seven days in a dedicated Cache Storage cache. `GalleryScene` passes that blob
URL to Three's `GLTFLoader`, so it never starts a second remote model request. Invalid
HTTP responses, corrupted GLBs and parse failures surface through the existing retry UI.
There is no local room-model fallback in the active runtime.

The hosting account and who can upload to it: **To be confirmed.**

After loading, `GalleryModel` changes a **clone** of the model; the original file is never modified:

- **Clones materials and enables shadows**, except for transparent (transmission) glass.
- **Calibrates the imported lighting** with `prepareImportedLighting` (`src/components/three/lighting/GalleryLighting.tsx`): one scale for all Blender lights, re-attached spot targets, each track spot aimed at a painting, and simple glass instead of refractive glass.

`GalleryModel` also finishes the artifacts, paints the pedestals and painting mounts, and adds coloured pools (`materials/`, `lighting/colourPools.ts`). The loader decodes meshopt-compressed models (Three's `MeshoptDecoder`). Two unwanted boards (`Cube.009`, `Cube.010`) are removed from the room before collision is built.

The website's own lights (`GalleryLighting`) are a soft hemisphere fill, one skylight "sun" (the only shadow caster), three painting spots and three exhibit spots. `FloorFinish` adds contact shadows and floor pools; it sits outside the room group, so collision and exhibit picking ignore it. Every value is in `src/components/three/lighting/lightingConfig.ts`; see [Gallery lighting](design-and-animation.md#5-gallery-lighting).

### Exhibits

`src/components/three/GalleryExhibits.tsx` reads `src/data/galleryExhibits.ts`:

- **Artifacts**: remain embedded in the one authorized gallery GLB. The legacy `artifacts` metadata and standalone files are inactive and are not requested at runtime.
- **Paintings**: 15 images from `/images/paintings/`, framed and hung at fixed wall positions (`mounts` in `GalleryExhibits.tsx`). Painting *n* uses mount *n*, so adding a 16th painting needs a new mount.

See [assets-and-blender.md](assets-and-blender.md#2-how-to-add-or-replace-an-exhibit) for adding exhibits.

### Skybox

`GalleryEnvironment.tsx` loads `/environments/skybox/rural_asphalt_road_4k.jpg` as an equirectangular background (intensity 0.85) and as a weak reflection source (0.25). It has its own error boundary, so a missing skybox never blocks the room.

### Loading feedback

While downloading, the welcome screen shows actual streamed bytes and a percentage when
`Content-Length` is available. Cache lookup, download, and model preparation have
separate labels. Drei's file count is shown only after the shared binary is ready.
Enter is enabled when `FirstPerson` calls `onReady` after the scene is prepared.

## 5. First-person controls

Main files: `src/components/three/controls/FirstPerson.tsx` and `src/components/three/collision/world.ts`.

| Setting | Value | Where |
| --- | --- | --- |
| Eye height | 1.65 units | `EYE_HEIGHT` in `world.ts` |
| Player radius | 0.3 units | `PLAYER_RADIUS` |
| Body top (for ignoring overhead geometry) | 1.85 units | `BODY_TOP` |
| Walking speed | 2.6 units/second | `FirstPerson.tsx` |
| Tour travel speed | 2.8 units/second | `FirstPerson.tsx` |
| Frame time cap | 0.05 s | Prevents jumps after a stall |
| Spawn | `[0, 1.65, 6]`, or the nearest clear spot | `findSpawn` |

The real-world size of one unit is **To be confirmed** with the modelling team.

**Keyboard:** WASD or arrow keys move relative to where you face. Diagonal speed is capped. There is no jumping or flying, and the floor is flat. **Escape** pauses.

**Looking:** hold and drag the scene, with mouse or touch. Pitch is limited so the view cannot flip.
- Mouse-lock (pointer lock) code exists in `FirstPerson.tsx`, but every Enter and Continue button starts drag-look mode (`dragLookOnly` is always true). **Mouse lock is therefore not reachable from the current interface.**

**Joystick** (`src/components/gallery/TouchMovement.tsx`):
- Shown automatically on touch devices (`(hover: none) and (pointer: coarse)`). Other devices can turn it on from Help.
- It uses pointer capture, with a dead zone of 0.08 of its range.
- Release, cancel or losing focus stops movement.
- Drag the scene with another finger to look.

**Automatic pauses:** movement stops when the window loses focus, the tab is hidden, or Help, Map or a painting panel opens.

**Selecting an exhibit:** there is no crosshair. Pointing at a painting or artifact gives it an ochre highlight and shows a small label with its name and "Discover its story". With a visible cursor, the cursor also turns into a pointer. What counts as pointing depends on the mode:
- **Mouse-look:** the centre of the view.
- **Cursor or drag-to-look:** the mouse position.
- **Keyboard walking with no recent mouse movement:** the centre of the view, so Enter opens what is ahead.

On touch screens nothing is highlighted from the centre; visitors tap the exhibit itself. Hovering never opens anything. Clicking or tapping an exhibit, pressing **Enter**, or using **Exhibits** in the header opens the exhibit view. A press that drags to look around is not a click: a mouse press may move 6 px, and a tap may move 12 px and must last under 0.5 s. See section 8.

### Collision

`buildCollisionWorld()` runs once on the loaded scene. All exhibits are added before it runs.

- **Architecture:** meshes named `Wall_…`, `Partition_…`, `Arch_Main…`, `Arch_Front…`, `Main_Door…`, `Rear_Door…`, `Rear_Boor…` (a typo in the model, kept on purpose) and `Window_…` are added to an **octree** and tested against a vertical **capsule**. The player slides along walls.
- **Everything else** that reaches body height (exhibits, plinths) becomes a simple **bounding box**. This is cheaper than testing detailed art meshes, but can leave extra space around irregular shapes.
- **Ignored:** meshes entirely above 1.85 units, meshes entirely below 0.06 units, and meshes with `userData.noCollision`.
- **Floor bounds:** taken from the mesh named `Gallery_Floor`. The default is x −18 to 18, z −8 to 8. You cannot leave these bounds.
- **No tunnelling:** each move is split into steps of at most 8 cm.

**Renaming walls in Blender breaks collision.** Keep these name prefixes.

## 6. Gallery map

`src/components/gallery/GalleryMap.tsx`, opened from the header or the pause menu:

- a schematic plan of the 36 × 16 unit floor, with a dot showing the visitor's position (updated about four times per second);
- a list of tour stops with **thumbnails**, rendered once from the loaded scene at 240 × 160 px (`captureStopThumbnails` in `tourStops.ts`). If thumbnails cannot be captured, a plain tile is shown;
- selecting a stop fades to that viewing position, then resumes drag-look walking.

## 7. Guided tour

Stops are defined in `src/components/three/controls/tourStops.ts`:

| id | Title | Looks at |
| --- | --- | --- |
| entrance | First perspective | fixed target |
| ribbon | Gye Nyame | `Gye_Nyame` |
| portrait | Portrait display | `African_bust` |
| western | Western display | `golden_stool` |
| board | Board display | `Oware_board` |
| vessel | Vessel display | `zulu_pot` |
| instrument | Instrument display | `kora` |

- A stop whose `node` is missing from the loaded scene is skipped, so the smaller local fallback room may show fewer stops.
- **Routes** (`routes.ts`) use A\* search on a 0.5-unit grid. Every segment is checked at 0.1-unit intervals with the same clearance as walking, so the tour cannot cut corners. If no route exists, the tour stops with a message.
- At each stop the tour **pauses for 6.5 seconds**, then moves on. Controls: Previous, Pause/Resume, Next, Restart (at the end) and Walk yourself.
- Opening Map, Help or a painting, pressing Escape, or switching tab pauses the tour.
- With reduced motion turned on, the tour jumps between stops instead of walking.

Stop titles are **display labels, not researched exhibit names.**

## 8. Painting information panels

The **exhibit view** (`src/components/gallery/ExhibitView.tsx`) is a modal `<dialog>`. The exhibit is on the left and its information on the right; on phones it is full screen, with the exhibit stacked above the text.

- **Catalogue:** `src/data/exhibits.ts` lists 15 paintings and 13 artifacts. `src/components/three/exhibitRegistry.ts` finds them in the loaded scene: paintings by `userData.exhibitId`, artifacts by object name. It also handles the hover highlight. Previous and Next only move between exhibits found in the room.
- **Paintings** are shown uncropped, with **Enlarge and zoom** (buttons, wheel, drag and pinch).
- **Artifacts** open in `ArtifactViewer.tsx`: rotate, zoom, rotate-left/right buttons and **Reset view**. The viewer shows a copy of the same object already loaded in the room, so nothing is downloaded again. It opens from the angle the visitor was looking from, and renders only when something changes. If 3D fails, it falls back to a photo when one exists.
- **Text** comes from `public/arts-history/` (see [assets-and-blender.md](assets-and-blender.md#exhibit-text-sources-and-audio-guides)). Tabs appear only when they have content.
- **Audio** (`AudioGuide.tsx`) plays only when the visitor presses Play. It lowers the gallery music to a quiet bed while it speaks (or stops it, for a recording with its own music, or when the visitor chose narration only) and restores it afterwards. It stops when the view closes or the exhibit changes. All fifteen paintings have a recording (see [assets-and-blender.md](assets-and-blender.md#audio-guides)); an exhibit without one shows "Audio guide coming soon".
- **While the view is open:** walking stops (which releases mouse lock), the guided tour pauses, and the camera is not moved.
- **Closing** (Escape, ×, or Back to gallery): focus returns to the control that opened the view. Walking resumes in drag-look mode without capturing the mouse. If a tour was running, it stays paused with its controls showing.

## 9. Audio

Music is played by one mixer, `src/lib/galleryAudio.ts`; the rules are pure functions in `src/lib/audioMix.ts` (unit-tested in `tests/galleryAudio.test.mjs`).

- **Tracks** are listed in `src/data/music.ts` with credit and licence; the visitor picks one, or none, in **Settings → Sound** (`GallerySettings.tsx`), with volume and mute. Choices are kept in `localStorage` (`src/lib/galleryPreferences.ts`, key `azania:gallery-preferences:v1`). The header has a Sound button for quick mute.
- **Starts only after interaction:** `galleryAudio.unlock()` runs inside the click or tap that enters the gallery. Volume goes through a Web Audio gain node, because iPhones ignore `audio.volume`.
- **Plays while** the visitor walks, tours, travels or reads an exhibit; it fades out on the paused controls, Map and Help, and stops when leaving the page.
- **Audio guides:** music ducks to 20 % (about −14 dB) in 0.35 s while a guide speaks and returns over 1.2 s. A recording with its own music bed (Mansa Musa, `musicBed: true` in `src/data/exhibits.ts`) silences the gallery music instead, so music never doubles. *During audio guides: narration only* stops music for every guide.
- **Footsteps** (optional) are a short synthesized sound, not a file.
- The gallery shows the mixer's state as `data-music="full|ducked|off"` on `<main>`; the browser tests read it.
