# AZANIA — a virtual gallery for Ghanaian art and cultural heritage

AZANIA is a student group project (CSSD 315). It has two parts:

- **The website** (`/`): an editorial homepage introducing the collection, curatorial themes and how to visit.
- **The 3D gallery** (`/gallery`): a Blender-built room you can walk through in the browser, with artifact models, wall paintings, a map and a guided tour.

The project is **in development**. The room, navigation and exhibits work, but exhibit descriptions, credits and image rights are still being researched (see [Project status](#project-status)).

## Technology

| Area | Used |
| --- | --- |
| Framework | Next.js 16 (App Router), React 19, TypeScript |
| 3D | Three.js 0.187, React Three Fiber 9, drei 10 |
| Styling | Tailwind CSS 4 import plus hand-written CSS in `app/globals.css` |
| Icons | lucide-react |
| Fonts | Bodoni Moda 600 (self-hosted, SIL Open Font License) for the AZANIA wordmark; Arial/Helvetica and Georgia system fonts elsewhere |
| 3D content | Blender exports (`.glb`) |

No animation library, backend, database or analytics is used.

## Getting started

**Requirements:** Node.js **22** (`.nvmrc`; run `nvm use`). The site itself runs on 20.9+ (Next.js 16), but the unit tests need 22.18+, and CI uses 22.

```bash
npm ci          # install exact dependency versions from package-lock.json
npm run dev     # start the development server at http://localhost:3000
```

Other commands:

```bash
npm run build                    # production build, includes TypeScript checking
npm run start                    # serve the production build after `npm run build`
npm run typecheck                # TypeScript only
npm run lint:oxlint              # lint (see note below)
npm test                         # unit tests: collision, tour routes, model cache (Node 22.18+)
npm run check:asset-versions     # the generated asset-version file is current
npm run check:hosted-assets      # the hosted 3D model is online and is the expected upload
npm run test:browser             # browser tests against a running build (see docs/ci-cd.md)
```

> `npm run lint` currently **fails**: `eslint.config.mjs` imports a path that the installed `eslint-config-next@15` does not provide (the project uses Next.js 16). Use `npm run lint:oxlint` until this is fixed.

GitHub Actions runs these checks on every pull request into `development` or `main`: see [docs/ci-cd.md](docs/ci-cd.md).

### Environment variables

**None are required.** The hosted model URL, size and ETag are recorded in `src/lib/hostedAssets.json`. `NEXT_PUBLIC_GALLERY_MODEL_URL` exists only for automated tests (a small fixture room) and must never be set for staging or production; see [docs/ci-cd.md](docs/ci-cd.md#environment-variables-and-secrets).

## What works today

| Feature | Status |
| --- | --- |
| Homepage: hero, collection grid with preview dialog, curatorial themes, "Look closer" exercise, visitor guide and FAQ, invitation finale | Complete |
| Gallery welcome screen with real loading progress and error/retry | Complete |
| First-person walking: WASD/arrow keys, drag to look, on-screen joystick for touch | Complete |
| Collision with walls, partitions and exhibits | Complete (9 automated tests) |
| Pause menu, help, return to entrance | Complete |
| Gallery map with thumbnails and jump-to-display | Complete |
| Guided tour (7 stops, automatic or manual) | Complete |
| 14 artifact models on plinths and 15 wall paintings with information panels | Complete, but labels, descriptions and credits are **placeholders** |
| Skybox seen through the skylights | Complete |
| Lighting | **Prototype**: exported Blender lights are scaled down for the web preview |
| Background music and sound settings | Complete: the gallery playlist (the default: Satie, Debussy, Evolving Drone, repeating), single tracks or no music, volume, mute and credits in Settings → Sound; quieter under audio guides, paused for Mansa Musa. The roaming track is disabled until its licence is confirmed |
| Offline access | Complete: optional download in Settings → Offline, with size, progress, retry, update and removal. See [docs/offline.md](docs/offline.md) |
| Field of view, walking sway, footsteps, stable camera | Complete: Settings → View and walking; sway is off with reduced motion |
| Moving accent light | **Prototype** on the portrait bust only, for review before wider use |
| Baked lightmaps | **Not connected**: images exist in `public/textures/lightmaps/` and are waiting on a matching Blender export |
| Mouse-lock look | **Code present but not enabled** by the current interface |
| Audio guides and transcripts, verified exhibit captions, cube-map reflections, refraction, deployment | **Planned** |

## Project status

Known limitations:

- Exhibit names follow the team's filenames. **Historical descriptions, attribution and image rights have not been verified.** No cultural provenance has been inferred.
- The gallery model is **13.7 MB** (meshopt-compressed) and is downloaded from a hosted server, then kept in the browser's Cache Storage for seven days (see [docs/gallery-asset-cache.md](docs/gallery-asset-cache.md)). If the download fails, the gallery shows an error with Try again, unless the visitor saved an offline copy ([docs/offline.md](docs/offline.md)).
- Layout has been tested in browser viewports only. **Physical phone and tablet testing is still outstanding.**
- Deployment: **To be confirmed.** CI is set up; no hosting provider is connected yet. The remaining setup is listed in [docs/ci-cd.md](docs/ci-cd.md#manual-setup-checklist).
- Project licence: **To be confirmed.** There is no `LICENSE` file.

## Folder structure

```text
app/                    Next.js routes: page.tsx (homepage), gallery/page.tsx, layout.tsx, globals.css (all styles)
src/
  components/layout/    Homepage sections (Intro, CollectionThemes, CloserLook, VisitGuide, …)
  components/gallery/   Gallery UI: GalleryPreview (welcome, header, panels), GalleryMap, TouchMovement, StudyCollection
  components/three/     3D scene: GalleryScene, GalleryExhibits, GalleryEnvironment
    controls/           First-person controller, tour stops, route planner
    collision/          Collision world (walls, exhibits, floor)
  data/                 Exhibit data: galleryExhibits.ts (3D), studies.ts (homepage cards)
  hooks/                Scroll and reveal animation hooks
  lib/assets.ts         Hosted and local asset URLs
public/                 Files served to the browser: models, images, skybox, fonts, lightmaps
assets/                 Empty placeholders for source files (artwork, audio, Blender)
docs/                   Project documentation (below)
tests/                  Node tests for collision and routing
```

Folders that only contain `.gitkeep` are placeholders and are not used by the code.

## Documentation

- [Architecture](docs/architecture.md): how the homepage and the 3D gallery are built, and how loading, movement, collision, map and tour work
- [Assets and Blender](docs/assets-and-blender.md): where assets live, how to add an exhibit, export rules, licences
- [Blender lightmap handoff](docs/blender-lightmap-handoff.md): checklist for the baked-lighting export
- [Design and animation](docs/design-and-animation.md): colours, type, responsive rules and motion
- [Testing](docs/testing.md): commands, browser checklist and outstanding device checks
- [Contributing](CONTRIBUTING.md): branches, pull requests and checks
- [QA evidence](docs/qa/responsive-qa-2026-12-07.md) and the [archived integration log](docs/archive/integration-log-2026-11-to-12.md)

`AGENTS.md` contains instructions for AI coding tools and is maintained by `next dev`; do not edit it by hand.

## Team

Contributors and roles: **To be confirmed.** Add names and responsibilities here.
