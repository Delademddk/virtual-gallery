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
│   ├── GalleryModel     room: hosted GLB, falling back to the local GLB
│   └── GalleryExhibits  14 artifact GLBs + 15 painting images
└── FirstPerson          camera, input, collision, map/tour data, then reports "ready"
```

### Room model: hosted first, local fallback

URLs are defined in `src/lib/assets.ts`:

| Constant | Value | Notes |
| --- | --- | --- |
| `ASSETS.gallery` | `https://pub-88143a0f276942df8ffa2728539467a4.r2.dev/models/gallery/Virtual_Gallery_Final.glb` | Hosted final model. Returned HTTP 200, 68,445,992 bytes, on 8 Dec 2026 |
| `LOCAL_ASSETS.gallery` | `/models/gallery.glb` | Older checked-in room (218,912 bytes, no textures) |

`GalleryAssetLoader` in `GalleryScene.tsx` extends Three's `GLTFLoader`. If the hosted file fails to download or parse, it loads the local file instead. If both fail, the error boundary shows "The 3D space couldn't load", with Try again and Browse the collection.

The hosting account and who can upload to it: **To be confirmed.**

After loading, `GalleryModel` changes a **clone** of the model; the original file is never modified:

- **Removes embedded preview objects** that the standalone exhibit files replace. The name list is the regular expression in `GalleryModel`, e.g. `golden_stool`, `kora`, `Oware_board`, `Cube001`.
- **Multiplies every exported light's intensity by 0.002.** The Blender values were far too bright for the web preview. This is a visual adjustment, not a calibrated lighting setup.
- **Clones materials and enables shadows**, except for transparent (transmission) glass.

The scene also adds its own ambient, hemisphere and one shadow-casting directional light.

### Exhibits

`src/components/three/GalleryExhibits.tsx` reads `src/data/galleryExhibits.ts`:

- **Artifacts**: 14 entries, each loading `/models/vg_artifacts/<file>.glb`. Each model is centred and scaled so its height matches `height` and its width or depth is at most 1.35 units, placed on a generated 1.5 × 1.5 plinth at `position`. Objects near the west wall (x ≤ −14) or east wall (x ≥ 13) are turned to face the aisle. The Gye Nyame board gets replacement colours because its export has none.
- **Paintings**: 15 images from `/images/paintings/`, framed and hung at fixed wall positions (`mounts` in `GalleryExhibits.tsx`). Painting *n* uses mount *n*, so adding a 16th painting needs a new mount.

See [assets-and-blender.md](assets-and-blender.md#2-how-to-add-or-replace-an-exhibit) for adding exhibits.

### Skybox

`GalleryEnvironment.tsx` loads `/environments/skybox/rural_asphalt_road_4k.jpg` as an equirectangular background (intensity 0.85) and as a weak reflection source (0.25). It has its own error boundary, so a missing skybox never blocks the room.

### Loading feedback

While loading, the welcome screen shows a progress bar and "*n* / *total* files". The counts come from drei's `useProgress`, which reads Three's default loading manager, so they are real file counts. Totals can grow as new files are discovered. When all files are loaded, the text changes to "Preparing the room…" while collision and thumbnails are built. Enter is enabled when `FirstPerson` calls `onReady`.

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

**Selecting an exhibit:** pointing at a painting or artifact (the mouse, or the centre of the view when walking by keyboard or touch) gives it an ochre highlight and shows its name with "Discover its story". Hovering never opens anything. Clicking or tapping it, pressing **Enter**, or using **Exhibits** in the header opens the exhibit view. A press that drags to look around does not count as a click. See section 8.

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
- **Audio** (`AudioGuide.tsx`) plays only when the visitor presses Play. It pauses the gallery music and restores it afterwards, and stops when the view closes or the exhibit changes. No recordings exist yet, so every exhibit shows "Audio guide coming soon".
- **While the view is open:** walking stops (which releases mouse lock), the guided tour pauses, and the camera is not moved.
- **Closing** (Escape, ×, or Back to gallery): focus returns to the control that opened the view. Walking resumes in drag-look mode without capturing the mouse. If a tour was running, it stays paused with its controls showing.

## 9. Audio

`GalleryPreview.tsx` contains an `<audio>` element pointing to `LOCAL_ASSETS.galleryMusic` (`/audio/aexbeats-safe_free-afro-beat-485507.mp3`). The track loops. It starts when the visitor presses Enter, Continue or a map/tour action; browsers only allow audio after a user gesture, and a blocked attempt is ignored silently. It pauses with the gallery's `pause()` (Escape, the Pause button, Map, Help, a lost window focus or a hidden tab). Opening a painting panel does **not** pause the music.

There is no volume or mute control in the interface yet. The file comes from the `Lois-Member-8` branch; see [assets-and-blender.md](assets-and-blender.md#audio).
