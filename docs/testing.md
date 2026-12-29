# Testing

How to check AZANIA before submitting a change. Commands were verified on 17 December 2026 with Node 22. GitHub Actions runs the automated checks on every pull request: see [ci-cd.md](ci-cd.md).

## Automated checks

| Command | What it checks | Status (28 Dec 2026) |
| --- | --- | --- |
| `npm run build` | Production build and TypeScript | Passes |
| `npm run typecheck` | TypeScript only (faster) | Passes |
| `npm run lint:oxlint` | Lint (`app`, `src`, `scripts`, `tests`) | Passes, 0 warnings |
| `npm run check:asset-versions` | `src/lib/assetVersions.generated.ts` is committed and current | Passes |
| `npm run check:hosted-assets` | The hosted model is online, is the recorded upload (size, ETag), is readable cross-origin and is glTF 2; downloads about 1 KB | Passes |
| `npm run test:browser` | Browser tests, desktop and phone (needs a running production build; see [ci-cd.md](ci-cd.md#running-the-checks-locally)): `layout` (controls never overlap, exhibit text never runs off screen and Close stays visible, hint, Settings, FOV, turning the phone while walking, reading and on the map), `selection` (no crosshair: tapping or clicking an exhibit opens it, dragging or a long press doesn't, the mouse-look label appears only on a target, Enter, Exhibits and Next), `onboarding`, `audio` (guides, ducking, no double music), `playlist` (the gallery playlist: starts only after entering, order and repeat, Previous/Play-Pause/Next, credits, ducking, pausing and resuming in place for Mansa Musa, one player, a failed track skipped without retries, remembered choice and volume), `offline` (download, then reopen with the network cut) | All pass with GPU rendering (29 Dec 2026). With software rendering (CI) the camera-movement checks are skipped, and so are the selection checks that aim at the portrait bust, which the CI fixture room doesn't contain. Simulated touches carry their own timestamps, as a touch screen's do: without them Chrome stamps the time it handled each event, which lags while the 3D view is drawing, so a quick tap could read as a long press. Chrome sometimes ignores the offline suite's 4 MB test storage quota; that check is then reported as skipped |
| `npm run lint` | ESLint | **Fails to start:** `eslint.config.mjs` imports `eslint-config-next/core-web-vitals`, which the installed `eslint-config-next@15` does not provide. To be fixed by the team. |
| `npm test` | 58 unit tests: collision and routes, the model cache, the offline download (`offlinePack`), music and preferences (`galleryAudio`), walking feel (`walking`) and the accent light (`accentLight`) | Passes on Node 22. **Fails on Node 20** with `ERR_UNKNOWN_FILE_EXTENSION ".ts"`, because the tests import TypeScript files directly. Use Node 22.18 or newer (`.nvmrc`). |

There are no automated visual or accessibility tests yet.

The navigation tests cover:
- a thin wall blocking from both sides without tunnelling;
- walking through a doorway;
- sliding along a wall at a fixed eye height;
- exhibits blocking movement, and the spawn point avoiding them;
- rotated walls and the floor boundary;
- overhead geometry not blocking;
- tour routes going around partitions without cutting corners;
- refusing an enclosed destination;
- starting a tour right beside an object.

## Browser checklist

Run `npm run dev` and open `http://localhost:3000`. Use your browser's device toolbar for viewport sizes.

### Viewports to check

| Name | Size |
| --- | --- |
| Small phone | 320 × 568 |
| Phone | 390 × 844 |
| Phone landscape | 844 × 390 |
| Tablet | 820 × 1180 (portrait) and 1024 × 768 (landscape) |
| Desktop | 1440 × 900 |

At each size, check: no sideways scrolling, no text or controls cut off, and no overlapping controls.

### Homepage

- [ ] The hero animates once: image zoom-out, letters, then text and button, finishing in about 1.5 s.
- [ ] The "Enter gallery" button can be clicked during the animation. In phone landscape it is visible without scrolling.
- [ ] Scrolling is never locked or pinned. The hero scrolls away normally.
- [ ] Section headings are fully readable once they appear, and they do not re-animate when you scroll back up.
- [ ] Collection cards appear one after another; hovering lifts a card; clicking opens the preview dialog; Escape or a click outside closes it.
- [ ] Theme tabs switch by click and by Arrow Up/Down, Home and End. The image crossfades and the page below does not move.
- [ ] "Look closer": Surface, Composition and Context change the image and text without moving anything around them.
- [ ] FAQ items open and close smoothly.
- [ ] Header links jump to the right sections.

### Gallery: loading and entry

- [ ] The welcome screen fades in, and the progress shows "*n* / *total* files", then "Preparing the room…".
- [ ] Enter stays disabled until ready, then fades into the room.
- [ ] Music starts after pressing Enter, loops, pauses with Escape and resumes with Continue.
- [ ] With the network offline after the page loads, or the hosted model blocked, the local fallback room loads. If everything fails, the error message offers Try again.

### Gallery: movement and collision

- [ ] WASD and arrow keys walk; diagonal walking is not faster.
- [ ] Dragging the scene looks around without flipping upside down.
- [ ] You cannot walk through walls, partitions, plinths or paintings; you slide along walls.
- [ ] You cannot leave the floor area.
- [ ] Escape opens the pause menu. Continue, Controls, Gallery map, Guided tour, Return to entrance and Leave gallery all work.
- [ ] Switching tab or window pauses movement.
- [ ] Clicking a painting opens its panel; "Back to the room" resumes.

### Gallery: joystick (touch emulation or a real device)

- [ ] The joystick appears automatically on touch devices. On desktop it can be turned on from Help.
- [ ] Dragging the thumb walks in all directions, including diagonally, and releasing it stops movement.
- [ ] The walk hint, joystick, build note and tour bar do not overlap at phone portrait and landscape sizes.

### Gallery: map and tour

- [ ] The map opens from the header and the pause menu, shows thumbnails, and shows your position dot moving.
- [ ] Selecting a stop fades to that view and walking resumes.
- [ ] The tour visits all 7 stops (fewer in the fallback room), pausing about 6.5 s at each, then shows "Tour complete".
- [ ] Previous, Next, Pause/Resume and Walk yourself work. Opening the map or Help pauses the tour.

### Gallery: exhibit view

- [ ] Pointing at a painting or object highlights it and shows its name and "Discover its story". Hovering alone opens nothing.
- [ ] Click, tap, Enter, or the Exhibits button opens the view. A drag to look around does not.
- [ ] Paintings are uncropped. Enlarge and zoom works with buttons, wheel, drag and pinch. Escape closes the enlarged view first, then the exhibit view.
- [ ] Artifacts rotate and zoom, and Reset view returns to the opening angle. Rotating does not scroll the page on touch.
- [ ] Tabs work with the arrow keys. Previous and Next switch exhibits without the layout moving.
- [ ] Closing returns focus to the opener and resumes walking without capturing the mouse. An interrupted tour stays paused.
- [ ] "Audio guide coming soon" shows for exhibits without a recording.

### Reduced motion

In Chrome DevTools, open the Rendering panel and set **Emulate CSS prefers-reduced-motion: reduce**. Then reload.

- [ ] All homepage content is visible immediately, with no fades or movement.
- [ ] Theme and detail switches change instantly.
- [ ] The guided tour jumps between stops instead of walking.

### Accessibility basics

- [ ] Everything is reachable with Tab and has a visible focus outline.
- [ ] "Skip introduction" appears on the first Tab press.
- [ ] Images have useful alt text, and decorative images use `alt=""`.

## Physical-device checks still outstanding

All recorded testing so far used **browser viewports or emulation, not real phones or tablets.** These checks are still needed before calling the site device-verified:

| Check | Status |
| --- | --- |
| iPhone (Safari): load time of the 13.7 MB model, frame rate, memory | **Outstanding** |
| Android (Chrome): the same | **Outstanding** |
| Tablet (iPad or Android) | **Outstanding** |
| Real simultaneous multitouch: joystick with one finger, look with another | **Outstanding** |
| Mobile address-bar resizing and notch/safe areas | **Outstanding** |
| Firefox and Safari desktop | **Outstanding** |
| Screen reader pass (VoiceOver or NVDA) | **Outstanding** |
| Browser zoom and text scaling | **Outstanding** |
| Background music on real phones (autoplay rules, iOS silent switch, volume slider, ducking under guides) | **Outstanding** |
| Offline download on a real phone (iPhone Safari and Home Screen, Android Chrome): download, airplane mode, reopen | **Outstanding** (passes in desktop and phone emulation) |
| Real rotation with toolbars and a notch or camera cut-out | **Outstanding** (emulated sizes pass) |
| Walking sway and footsteps feel, and frame rate, on a mid-range phone | **Outstanding** |
| Accent light cost on a mid-range phone | **Outstanding** |

Record results in `docs/qa/` with the date, device, browser and what passed or failed.

## Recorded test evidence

- **7 Dec 2026, responsive QA:** nine viewport sizes, gallery panels, toolbar and tour fit. See [qa/responsive-qa-2026-12-07.md](qa/responsive-qa-2026-12-07.md).
- **8 Dec 2026, motion refinement QA** (headless Chrome at 390 × 844, 820 × 1180, 1440 × 900 and 844 × 390):
  - no horizontal overflow and no measured layout shift;
  - hero sequence finishes in 1.4 s and the Enter button is clickable at 300 ms;
  - theme and "Look closer" switching moved nothing (pixel-identical positions);
  - every entrance fired once;
  - scrolling held about 60 fps (95th-percentile frame 17.5 ms);
  - with reduced motion emulated: nothing hidden and no running animations;
  - in the gallery: real file counts shown, joystick drag moved the view, and map and tour fit without overlaps on phone and landscape.
- **Earlier evidence** (collision checks against the full model, tour completion, map thumbnails): see the [archived integration log](archive/integration-log-2026-11-to-12.md).

**Note for automated testing:** headless Chrome renders the 3D gallery with software graphics at roughly 1 frame per second. CSS animations in `/gallery` can therefore look frozen in automated screenshots. This is a test-environment limit; check animations on real hardware.

## Repeatable views and loading measurements

- In development, `/gallery?view=x,y,z,lookX,lookY,lookZ` places the camera when the room is ready (for example `?view=0.6,1.65,-1.8,4.1,2.4,-1.8` faces the partition's west side). Production builds ignore it.
- Loading steps are recorded as `azania:*` marks and measures in the Performance panel: `model-request`, `model-downloaded` or `model-from-cache`, `model-parsed`, `materials`, `collision`, `routes`, `thumbnails`, `walk-ready`. Measure fresh visits in a new browser profile and repeat visits in the same profile, on a production build (`npm run build && npm start`). Results: [gallery-asset-cache.md](gallery-asset-cache.md#speed-measured-9-december-2026).

## Visual review without hover highlights

In development, open `/gallery?nohover` to turn off the hover highlight and label (for screenshots of materials and lighting). Production builds ignore the flag. With it, Enter does not open the centred exhibit; use a click or **Exhibits**.
