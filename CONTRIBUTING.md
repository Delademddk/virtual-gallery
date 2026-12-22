# Contributing to AZANIA

Thanks for helping build the gallery. This guide describes how the team has been working so far, based on the repository history. Anything not yet agreed is marked **To be confirmed**.

## Branches

| Branch | Purpose |
| --- | --- |
| `main` | Stable branch and the GitHub default. Updated by pull request from `development` (e.g. PR #12). |
| `development` | Integration branch. Feature work is merged here first. |
| `feature/<topic>` | Feature work, e.g. `feature/gallery-building`, `feature/artifacts-history`, `feature/player-controls`. |
| Other existing branches | `codex/azania-redesign`, `VG_artifacts`, `TexturingArtifacts`, `Lois-Member-8`, `Eli's-Work` |

The current flow, used since PR #9:

```text
feature/<topic>  ──PR──▶  development  ──PR──▶  main
```

1. Update your local copy: `git checkout development && git pull`.
2. Create a branch: `git checkout -b feature/<short-topic>`. Use lowercase words joined by hyphens.
3. Commit in small, focused steps and push your branch.
4. Open a pull request **into `development`**, not `main`.
5. `.github/CODEOWNERS` assigns every file to the repository owner, so they are asked to review each pull request automatically.

`main` has a ruleset that requires a pull request and blocks force-pushes and deletion (checked 17 Dec 2026; 0 approvals required). Making CI a required check, and protecting `development` the same way, needs an admin: see [docs/ci-cd.md](docs/ci-cd.md#manual-setup-checklist). Merges into `development` deploy to staging and merges into `main` to production once hosting is connected.

### Commit messages

Most commits use a short summary, some with a type prefix (`feat(lighting): added skybox environment image`, `chore: …`). Recommended: a short, present-tense summary of what changed and why, e.g. `Add kora to the eastern display`. Avoid messages like "trials" or "demo". A required format: **To be confirmed.**

## Before you open a pull request

GitHub Actions runs the same checks on your pull request ([docs/ci-cd.md](docs/ci-cd.md)); running them first saves a round trip. Use Node 22 (`nvm use`):

```bash
npm run check:asset-versions   # must pass: commit src/lib/assetVersions.generated.ts if you changed public/
npm run typecheck              # must pass
npm run lint:oxlint            # must pass (npm run lint is currently broken)
npm test                       # must pass: collision, tour routes, model cache
npm run build                  # must pass: production build
```

If you changed movement, collision, the tour, onboarding or audio, also run the browser tests on your own machine (CI's runners have no GPU, so CI skips the camera-movement checks); see [docs/ci-cd.md](docs/ci-cd.md#running-the-checks-locally).

Then:

- Try your change in the browser at phone (390 × 844), phone landscape (844 × 390) and desktop (1440 × 900) sizes.
- If you changed the gallery: walk around your change, check collision, and run the guided tour.
- If you changed animation: check with reduced motion emulated.
- In the pull request description, say what you tested and on which devices. Say clearly what you did **not** test.

## Code guidelines

- **Use TypeScript and function components.** Add `"use client"` only for components that need browser features or state.
- **Put data in `src/data/`, not in components.** Exhibit lists, labels and positions belong there.
- **Put asset URLs in `src/lib/assets.ts`** when they may change (hosted files) or are shared.
- **Styles live in `app/globals.css`.** Group new rules with their section, and reuse the motion classes described in [docs/design-and-animation.md](docs/design-and-animation.md).
- **Animate only `transform` and `opacity`, and never pin or lock scrolling.** Every animation must work with reduced motion.
- **Keep Blender object names** used for collision and tour stops (see [docs/assets-and-blender.md](docs/assets-and-blender.md#3-naming-scale-orientation-and-position)).
- **Do not add dependencies** (especially animation or 3D libraries) without agreeing with the team.
- **Keep accessibility:** real buttons and links, visible focus, alt text, and keyboard support for interactive widgets.
- **This project uses Next.js 16, which differs from older tutorials.** Check `node_modules/next/dist/docs/` when unsure.
- **Do not edit `AGENTS.md`.** It holds instructions for AI coding tools and is rewritten by `next dev`.

## Documentation guidelines

- Update the matching document in `docs/` in the same pull request as the code change.
- Describe only what exists. Label work as **Complete**, **Prototype** or **Planned**, and write **To be confirmed** for unknown facts.
- Record test results with a date, device and browser. Put longer reports in `docs/qa/`.
- Move outdated documents to `docs/archive/` with a status note at the top, rather than deleting useful history.
- Use relative links, e.g. `[Testing](docs/testing.md)`, and check that they work.

## Large binary files (models, images, audio)

The repository does not use Git LFS. Every binary committed stays in the history forever and makes cloning slower.

- **Very large models stay out of git.** The room model (13.7 MB compressed, 68 MB uncompressed) is hosted externally (recorded in `src/lib/hostedAssets.json`). Upload a new model under a new, versioned name **before** the pull request that points to it; see [docs/ci-cd.md](docs/ci-cd.md#3d-asset-delivery). GitHub warns above 50 MB and rejects files above 100 MB.
- **Optimise before committing:** JPEG images, sensible texture sizes (2048 px or less unless needed), and compressed `.glb` exports.
- **Only files the website loads belong in `public/`.** Everything in `public/` is publicly downloadable. Source files (`.blend`, `.blend1`, raw renders) should go in `assets/`. Moving the existing `.blend` files there is a **team decision, To be confirmed**.
- **Do not commit** `.blend1` backups, practice files or test text files.
- **Record the source and licence** of every third-party asset in [docs/assets-and-blender.md](docs/assets-and-blender.md#7-attribution-and-licences) in the same pull request.
- **Never commit secrets.** `.env*` files are already ignored by git.
