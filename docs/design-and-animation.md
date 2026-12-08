# Design and animation

The visual and motion rules for AZANIA. All styles are in `app/globals.css`. The motion rules are grouped at the end of that file under **"AZANIA motion system"**.

> `globals.css` grew in layers and still contains unused rules from earlier designs, such as `.intro`, `.hero-scene` and `.round-entry`. Check that a class is still used before relying on its styles.

## 1. Look and feel

A contemporary exhibition: black-and-white, generous space, large serif and sans-serif type, with the artworks providing colour.

### Colours

Approved identity (8 December 2026). The values are CSS variables in `:root`, in the "AZANIA colour identity" block at the end of `app/globals.css`.

| Token | Value | Use | Text on it |
| --- | --- | --- | --- |
| `--ivory` (`--paper`) | `#f6f0e4` | Page and reading areas | Charcoal 15.1:1 |
| `--ivory-deep` | `#ede3cf` | Themes and visitor-guide sections, picture mats | Charcoal 13.5:1 |
| `--ink` | `#1d1b18` | Type; dramatic sections (Invitation finale) | Ivory 15.1:1 |
| `--muted` | `#5e574c` | Secondary text and captions | 6.3:1 on ivory |
| `--ochre` | `#d29b2b` | Accent: story section, hero label, bands | **Charcoal only** (6.9:1); ivory fails |
| `--ochre-ink` | `#7f570f` | Small accent text on either ivory | 5.6:1 / 5.0:1 |
| `--terracotta` | `#a84828` | Accent: hero arch, card backdrop, hover | Ivory 5.1:1 |
| `--green` | `#1e4a38` | Support: footer field, card backdrop | Ivory 8.9:1. Ochre text fails (4.05:1). |
| `--teal` | `#1f6e6e` | Support: card backdrop | Ivory 5.3:1 |

Use one colour field per section. Never make a page or component multicoloured.

### Pattern bands

`src/components/layout/PatternBand.tsx` draws three **original** geometric bands: `weft` (stripes), `step` (zigzag) and `check`. They are inspired by weaving and repetition, but they are **not** kente, adinkra or any named traditional motif. Use them only at section edges, never behind text. They currently appear at the hero's left edge and bottom, after the collection, above the story section and along the footer's top edge. Each band slides in segment by segment, once.

### Typography

| Font | Use |
| --- | --- |
| **Bodoni Moda 600** (`--font-azania`, self-hosted) | The AZANIA wordmark and a few display headings. Keep this font for the wordmark. |
| Arial / Helvetica | Body text, navigation and large sans headings |
| Georgia italic (`<i>`) | The italic second line of headings, e.g. "*way of seeing.*" |

**Minimum sizes, enforced by the "Type floor" rules in `globals.css`:** body sentences at least **16px**; important labels at least **14px**. Text that is decorative and hidden from screen readers is exempt: the ribbon, the gallery passes and the large numerals.

### Responsive breakpoints

| Media query | What changes |
| --- | --- |
| `max-width: 1000px` | Theme and "Look closer" layouts tighten; the detail reader moves under the image |
| `max-width: 900px` | Header caption hidden; gallery header shows icons only |
| `max-width: 600px` | Phone layout: single column, two-column artifact grid, compact header, separate mobile hero button |
| `max-width: 380px` | Very small phones: compact gallery toolbar |
| `max-height: 600px` | Short screens: compact gallery map, panels and welcome |
| `orientation: landscape and max-height: 560px` | Phone landscape: compact hero so the Enter button stays visible |
| `hover: none and pointer: coarse` | Touch devices: joystick and touch-specific hints |

Use `svh` units for full-screen areas so mobile address bars do not hide content. Respect `env(safe-area-inset-*)` near screen edges in the gallery.

## 2. Homepage animation approach

Motion supports reading. There are a few deliberate moments; everything else stays quiet.

### Memorable moments

0. **Woven reveal opening:** storyboarded, **not built yet**. It is waiting for approval.

1. **Hero entrance**, about 1.5 s, plays once on load:
   - the gallery photo fades in and zooms out from 108% to 100% over 1.4 s (`hero-settle`);
   - the AZANIA letters rise one after another, 60 ms apart (`glyph-rise`);
   - the overline, headline, description and Enter button follow (`.hero-step` with `--step`).
   The hero is **not pinned**. As it scrolls away, the copy fades and lifts slightly.
2. **Statement words**: "Art has a place. Now, so do you." rises word by word.
3. **Gallery passes**: in the Invitation finale the passes drop in and land with a small overshoot.

### Quiet transitions

- **Section entrances:** labels, paragraphs and images fade up 28 px. Headings rise **line by line** (`RevealLines` in `MotionSection.tsx`). Cards and visit steps are **staggered** (`.reveal-stagger` with `--i`).
- **Theme switching:** the panels are stacked, and the new image crossfades over the old one. The text fades out quickly and fades in after a short delay. The section height never changes.
- **"Look closer":** one image layer per photograph. Switching views zooms within a layer or crossfades between layers. The window has a fixed aspect ratio and the notes are stacked, so nothing around it moves.
- **Hover and press feedback:** cards lift by 6 px, arrows nudge diagonally, underlines draw in from the left, buttons scale to 0.97 when pressed, and FAQ answers open smoothly (`::details-content` where supported, otherwise a fade).
- **Gallery:** the welcome screen fades in, the loading bar fills from real file counts, and entering fades the welcome out over 600 ms.

### How it works

| Piece | File | Purpose |
| --- | --- | --- |
| `useReveal()` | `src/hooks/useReveal.ts` | Finds `[data-reveal]` elements and sets them to `pending`, then to `shown` the **first** time they enter the viewport. Entrances never replay. |
| `MotionSection`, `RevealLines` | `src/components/layout/MotionSection.tsx` | Section wrapper using `useReveal`; heading helper that puts each child on its own line |
| `useScrollProgress()` | `src/hooks/useScrollProgress.ts` | Writes `--motion-p` (0–1) for the hero scroll-away and the ribbon. Listens to scroll **only while the element is on screen.** |
| CSS classes | `app/globals.css` | `.reveal`, `.reveal-late`, `.reveal-image`, `.reveal-stagger`, `.reveal-lines`, `.hero-step`, `.hero-quiet` |

To animate a new element, add `className="reveal" data-reveal=""` inside a section that uses `useReveal` (for example `MotionSection`). No JavaScript changes are needed.

Content is visible in the server HTML, and the hidden `pending` state is only added after the page loads. If JavaScript fails, nothing stays invisible. Elements already on screen when the page loads are shown immediately.

## 3. Reduced motion

When the visitor's system has "reduce motion" turned on (`prefers-reduced-motion: reduce`):

- a global rule removes all CSS animations and transitions;
- `useReveal` marks everything as shown at once, so nothing waits to appear;
- `useScrollProgress` stops writing scroll values, so the hero and ribbon stay still;
- the guided tour jumps between stops instead of walking (`FirstPerson.tsx`);
- smooth scrolling for anchor links is turned off.

Every new animation must have a sensible final state without motion. Check it with the browser's emulation; see [testing.md](testing.md#reduced-motion).

## 4. Rules for readability and performance

1. **Animate only `transform` and `opacity`.** Avoid animating layout properties such as width, height, top or margin. Avoid filters such as blur. The FAQ height animation is the one deliberate exception.
2. **No pinned or scroll-locked sections.** The page must always scroll normally.
3. **Play entrances once.** Do not replay them on scroll-up.
4. **Do not block controls.** Buttons and links must work during an animation, so never set `pointer-events: none` on them while they animate. Do not hide essential gallery controls behind an animation.
5. **Keep text readable over images.** The hero uses a light gradient overlay (`.cinematic-gallery .cinematic-stage::after`) behind black text. Keep it when changing the photo, and check contrast.
6. **Prevent layout shift.** Give images a fixed size or aspect ratio. Use stacked layers (CSS grid `grid-area: 1 / 1`) for content that switches.
7. **Pause off-screen work.** Scroll-linked effects use `useScrollProgress`, which stops listening off screen. The 3D canvas stops continuous rendering while paused.
8. **One WebGL canvas.** Only `/gallery` uses WebGL. The homepage uses pre-rendered images; do not add another canvas there.
9. **No new animation libraries** unless the team agrees; CSS covers current needs.
10. **Typical timings:** about 0.2 s for button feedback, 0.5–0.9 s for entrances, and 90 ms stagger steps. The easing is `--ease-out` (`cubic-bezier(0.16, 1, 0.3, 1)`).

## First-look opening interface

`src/components/layout/Entrance.tsx` adds a native modal dialog before the homepage on a fresh tab session. Three static preview cards introduce Objects, Artworks and The space. The cards settle in about 1.5 seconds, and the interface stays until Explore AZANIA or Skip intro is selected. Escape also skips. No audio plays, and no gallery GLB is loaded by this component.

The key `azania:first-look:v1` in sessionStorage records dismissal, with an in-memory fallback if storage is unavailable. Refresh and returning from the gallery do not replay the opening. Direct hash links bypass it. Reduced-motion preference skips the opening entirely and switching the preference while open dismisses it. Without JavaScript or native dialog support, the closed dialog does not block the homepage. Dismissal has a timer independent of CSS animation events. Focus moves to the homepage main landmark and body scrolling is restored. Native modal behaviour makes the background inert while open.

Browser QA: initial desktop appearance, all three images, 320/390 px phone widths, 768 px tablet and 844 × 390 landscape checked. No horizontal dialog overflow detected. Explore transition, keyboard Skip intro, Escape, refresh suppression and gallery-return suppression verified. Build/TypeScript and git diff checks pass. Reduced-motion OS behaviour and screen-reader behaviour still need device verification. No commit or push performed in this pass.
