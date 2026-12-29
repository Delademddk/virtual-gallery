# CI/CD

How changes are checked, released and rolled back. Written 17 December 2026.

**Status:** continuous integration (GitHub Actions) is ready in `.github/workflows/`.
**Deployment is not set up yet**: no hosting provider for the site could be identified (see
[Deployment](#deployment)), so there is deliberately no deployment job. The steps that
need a repository admin or the hosting account are listed under
[Manual setup](#manual-setup-checklist).

```mermaid
flowchart LR
  feature["Feature branch"] -->|pull request| prchecks{{"Pull request checks:<br/>Checks, Browser tests<br/>(Hosted assets if the model URL changed)"}}
  prchecks -->|"review and checks pass, merge"| development["development branch"]
  development -->|"CI passes, auto-deploy"| staging[("Staging site")]
  development -->|"reviewed pull request and CI"| main["main branch"]
  main -->|"CI passes, approved deploy"| production[("Production site")]
  assets[("Asset host, Cloudflare:<br/>versioned .glb files")]
  staging -.->|loads the model| assets
  production -.->|loads the model| assets
  nightly(["Hosted assets check:<br/>daily and on model changes"]) -.->|"HEAD and a 12-byte range request"| assets
```

## Branch flow

The team already works this way (see [CONTRIBUTING.md](../CONTRIBUTING.md#branches)); CI and
deployment are fitted onto it:

| Step | Branch | What runs | Result |
| --- | --- | --- | --- |
| 1 | `feature/<topic>` | Nothing until a pull request is opened | |
| 2 | Pull request → `development` | CI: **Checks**, **Browser tests**; **Hosted assets** if the model URL changed | Must pass before merging |
| 3 | `development` | CI again on the merged commit, then the staging deployment | Staging site |
| 4 | Pull request `development` → `main` | CI as in step 2, plus a review | Must pass and be approved |
| 5 | `main` | CI, then the production deployment after approval | Production site |

## Workflows

| Workflow | File | Triggers | Jobs |
| --- | --- | --- | --- |
| CI | `.github/workflows/ci.yml` | Pull requests into `development` or `main`; pushes to `development` or `main`; manual | **Checks**, **Browser tests** |
| Hosted assets | `.github/workflows/hosted-assets.yml` | Pull requests and pushes that change the model URL (`src/lib/hostedAssets.json`, `src/lib/assets.ts`, the check script or the workflow); daily at 06:17 UTC; manual | **Hosted model available** |

Both use Node from `.nvmrc` (22), a read-only token (`contents: read`), no secrets and plain
`pull_request` triggers, so pull requests from forks are safe. Actions are pinned to commit
SHAs. A newer push to the same pull request or branch cancels the older run.

### Checks

1. `npm ci`: exact versions from `package-lock.json`, with npm's download cache.
2. `npm run check:asset-versions`: `src/lib/assetVersions.generated.ts` is committed and matches
   the files in `public/` (fails if you added or changed an image or recording without
   running `npm run dev` or `node scripts/asset-versions.mjs`).
3. `npm run typecheck`: generates the Next.js route types (`next typegen`), then runs TypeScript.
4. `npm run lint:oxlint` (`npm run lint` uses ESLint, whose configuration is broken; see
   [testing.md](testing.md#automated-checks)).
5. `npm test`: unit tests for collision, tour routes and the model cache (`tests/*.test.mjs`).
6. `npm run build`: the production build, as deployed, with the Next.js build cache restored.
7. `git diff --exit-code`: the build changed no tracked file.

### Browser tests

Builds the site with a **small fixture room** and runs the browser suites against
`npm start` in headless Chrome, at desktop (1440 × 900) and phone (390 × 844, touch) sizes:

- `tests/browser/audio.browser.mjs`: audio guides. Each exhibit plays its intended file (including
  the Mansa Musa mix and its music credit), nothing downloads before Play, play/pause, seeking,
  replay, switching and closing exhibits, a failed download and recovery, and the gallery music
  pausing and coming back.
- `tests/browser/onboarding.browser.mjs`: the welcome options, feature guide, mouse-look and Escape,
  the controls panel and every toolbar option, drag-to-look, touch controls and the
  pointer-lock-denied fallback.

The fixture is `public/models/gallery.glb` (219 KB, the same room layout without textures),
selected at build time with `NEXT_PUBLIC_GALLERY_MODEL_URL=/models/gallery.glb`. CI therefore
never downloads the hosted 13.7 MB model; that is checked by its own workflow.

GitHub's runners have no GPU, so WebGL is rendered in software at about one frame every five
seconds. The 10 checks that need the camera to move (walking, dragging to look, the tour moving,
the camera staying still while paused) are reported as **SKIP** there, not as passes. They run on any machine with a GPU:
run the browser tests locally before merging changes to movement, collision or the tour.

On failure, screenshots, the browser console log, `results.json` per suite and the server log
are uploaded as the `browser-test-results` artifact (kept 14 days).

### Hosted assets

`npm run check:hosted-assets` checks every file in `src/lib/hostedAssets.json` without
downloading it (about 1 KB per file): HEAD returns 200 with the recorded size and ETag (so it is
the exact upload the code expects), cross-origin reads are allowed for each origin in the
`SITE_ORIGINS` repository variable, and a 12-byte range request returns a glTF 2 header with the
same length. It is not a required check (it only runs when the model URL changes); it runs daily
so an asset-host problem is noticed even when nobody is changing code.

### Running the checks locally

```bash
nvm use                       # Node 22 from .nvmrc (the unit tests need 22.18+)
npm ci
npm run check:asset-versions && npm run typecheck && npm run lint:oxlint && npm test && npm run build
npm run check:hosted-assets   # needs the internet

# Browser tests, against a fixture build (uses your installed Chrome; CHROME_PATH to override)
NEXT_PUBLIC_GALLERY_MODEL_URL=/models/gallery.glb npm run build
npm start &                   # http://localhost:3000
BASE_URL=http://localhost:3000 npm run test:browser          # all suites
BASE_URL=http://localhost:3000 npm run test:browser -- audio # one suite
```

Rebuild without `NEXT_PUBLIC_GALLERY_MODEL_URL` afterwards: a fixture build must never be
deployed.

## Deployment

### Hosting provider: not identified (checked 17 Dec 2026)

- The repository has no deployment configuration (no `vercel.json`, `netlify.toml`,
  `wrangler.toml` or similar) and the README lists deployment as **To be confirmed**.
- GitHub shows no environments, no deployments and no commit statuses from a hosting app on
  `main`, `development` or `codex/azania-redesign`, so no provider's Git integration is connected.
- The 3D model is served from `assets.randgfoods.com` through **Cloudflare** (its response
  headers say so); that is the asset host, not the site host.

So no deployment job was added: one that "succeeds" without deploying anything would be
misleading. Once the team chooses or confirms the provider, follow the steps below.

### Recommended setup: the provider's Git integration

Most hosts for Next.js (Vercel natively; Cloudflare via the OpenNext adapter; Netlify) can
deploy straight from GitHub. Use that, so there is exactly one deployment per commit:

1. Connect the repository in the hosting account.
2. **Production branch: `main`.** Configure a second environment that deploys **`development`**
   as staging (with its own URL). Pull request previews are optional and should not use
   production settings.
3. Build command `npm run build`, install command `npm ci`, Node version 22 (as `.nvmrc`).
   The site uses Next.js server features (`headers()` in `next.config.ts`, Cache Components),
   so deploy it as a Next.js app, not as a static export.
4. Environment variables: none are needed today. **Do not set
   `NEXT_PUBLIC_GALLERY_MODEL_URL`** in staging or production; it is for tests only.
5. Make sure only CI-checked commits deploy: protect `development` and `main` with the required
   checks below, so nothing reaches those branches without passing CI. If the provider can
   wait for GitHub checks before promoting a production deployment, turn that on as well.
6. Production approval: with Git integration, the approval is the reviewed pull request into
   `main` (see the rulesets below). If the provider offers manual promotion, use it for
   production.

### Alternative: deploy from GitHub Actions

Choose this only if the provider has no Git integration or the team wants GitHub to hold the
approval step. Then turn the provider's own automatic deployments **off**, to avoid deploying
twice, and add a deploy workflow that:

- runs on `workflow_run` of **CI** when it completed successfully for a push to
  `development` or `main` (so CI must pass first), and deploys the exact commit CI checked;
- uses `environment: staging` for `development` and `environment: production` for `main`;
- reads the provider's token from **environment secrets**, never repository-wide secrets, and
  never runs on `pull_request_target`, so pull requests cannot reach them.

Secrets, by name only (create the ones for the chosen provider):

| Provider | Secret (per environment) | Variable (per environment) |
| --- | --- | --- |
| Vercel | `VERCEL_TOKEN` | `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` |
| Cloudflare | `CLOUDFLARE_API_TOKEN` | `CLOUDFLARE_ACCOUNT_ID` |
| Netlify | `NETLIFY_AUTH_TOKEN` | `NETLIFY_SITE_ID` |

### Environments

Create in **Settings → Environments** (needs admin):

| Environment | Deployment branches | Protection | Secrets / variables |
| --- | --- | --- | --- |
| `staging` | `development` only | None | The provider's staging token and IDs (Actions route only) |
| `production` | `main` only | Required reviewers (at least one person other than the author; tick "Prevent self-review"), optionally a wait timer | The provider's production token and IDs (Actions route only) |

With the Git-integration route these environments still document the URLs and can hold
`SITE_ORIGINS`-style variables, but hold no tokens.

## Manual setup checklist

Needs a repository admin (this repository's owner) or the hosting account:

1. **Rulesets** (Settings → Rules → Rulesets):
   - The existing **`main`** ruleset already requires pull requests and blocks deletion and
     force-pushes. Add the required status checks **`Checks`** and **`Browser tests`** (source:
     GitHub Actions; they appear after CI has run once), raise required approvals from 0 to
     **1**, and consider **Require review from Code Owners** (`.github/CODEOWNERS` assigns
     everything to the owner).
   - Add a ruleset for **`development`**: require a pull request, the same two status checks,
     and block deletion and force-pushes.
   - Do not require **Hosted model available**: it only runs when the model URL changes.
2. **Repository variable** `SITE_ORIGINS` (Settings → Secrets and variables → Actions →
   Variables): the staging and production site origins, comma-separated, e.g.
   `https://staging.example.org,https://example.org`.
3. **Environments** `staging` and `production` as in the table above.
4. **Hosting:** choose or confirm the provider and connect it as described above.
5. **Asset host:** confirm who can upload to it, and set long-lived caching on versioned files
   (see below).

## 3D asset delivery

Large models and Blender files stay out of git ([CONTRIBUTING.md](../CONTRIBUTING.md#large-binary-files-models-images-audio));
the site loads the room from the asset host. `src/lib/hostedAssets.json` records the exact file
the code expects:

```json
{ "gallery": { "url": "https://assets.randgfoods.com/assets/models/Virtual_Gallery_Final.meshopt-b7c4fae2f0.glb",
               "bytes": 13725092, "etag": "e78a4c165028c53a3bcf960c80fd2118" } }
```

**Rules**

- **Never overwrite a published model.** Upload each new version under a new, versioned name
  (e.g. `Virtual_Gallery_Final.meshopt-b7c4fae2f0.glb`, the first 10 characters of its SHA-256),
  so the site, browsers' caches and the gallery's own Cache Storage always get the file the
  code names. Overwriting would change what an already-deployed site shows.
- **Upload before deploying the code that uses it.** The order is:
  1. Upload the new file to the asset host next to the current one. Serve it with
     `Cache-Control: public, max-age=31536000, immutable`, and the same cross-origin settings as
     the current model (`Access-Control-Allow-Origin` for the site origins, range requests).
  2. Read its size and ETag: `curl -sI <url> | grep -iE 'content-length|etag'`.
  3. In a pull request, change `url`, `bytes` and `etag` in `src/lib/hostedAssets.json`.
     The **Hosted assets** workflow runs on that pull request and fails if the file is missing,
     different or not readable cross-origin.
  4. Merge into `development`, check staging, then promote to `main` as usual.
- Keep older model files on the host for at least a few releases, so a rollback has something
  to point at.

**Current model (switched 22 Dec 2026):** the optimised room,
`/assets/models/Virtual_Gallery_Final.meshopt-b7c4fae2f0.glb` on the asset host (note the
`assets/models/` folder, which mirrors the repository; the previous model is in `models/gallery/`).
It is byte-identical to the repository copy (SHA-256 `b7c4fae2f0…`) and is served with
`Cache-Control: public, max-age=31536000, immutable`. To roll back, point `hostedAssets.json`
at `https://assets.randgfoods.com/models/gallery/Virtual_Gallery_Final.glb` (68,445,992 bytes,
ETag `f91c1bb56863718b1079e5a89ef6897c`), which stays on the host.

## Rollback

| What | How |
| --- | --- |
| **Site** (any bad release) | Use the provider's "promote previous deployment" / instant rollback to the last good production deployment. Then fix forward, or revert the bad merge on `main` with `git revert` in a pull request (CI runs on it as usual). |
| **Model URL** | Revert the change to `src/lib/hostedAssets.json` in a pull request and deploy. Because the old file is still on the host under its own name, the site immediately loads it again; the gallery's Cache Storage is keyed by URL and drops the other entry on the next visit. |
| **Model file** | Never edited in place, so there is nothing to restore on the host; roll back the URL as above. |
| **Staging** | Same as the site, on `development`. |

## Environment variables and secrets

| Name | Kind | Where | Purpose |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_GALLERY_MODEL_URL` | Build-time variable | CI browser job only | Points the gallery at the fixture room. **Never set it for staging or production.** |
| `SITE_ORIGINS` | Repository variable | Hosted assets workflow | Site origins that must be allowed to read the model cross-origin |
| `BASE_URL`, `BROWSER_GL`, `BROWSER_TEST_OUTPUT`, `CHROME_PATH`, `MOBILE` | Test settings | Browser tests | See the comments at the top of `tests/browser/cdp.mjs` and `run.mjs` |
| `NEXT_TELEMETRY_DISABLED` | CI setting | Both CI jobs | Turns off Next.js telemetry in CI |
| Provider token and IDs | Environment secrets / variables | Only if deploying from Actions | See [the table above](#alternative-deploy-from-github-actions) |

The site itself reads no other environment variables.
