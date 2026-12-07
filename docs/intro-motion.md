# Personal OS intro — Progress takes shape

Software · 10 seconds · silent · one continuous Blender shot, handed off to the live website by Bang Motion's seekable GSAP timeline.

## Blender production

[Open the editable master](../motion/Progress%20Takes%20Shape.blend) or see the [render instructions](../motion/README.md). The site uses a transparent 1280×720 WebM; the fonts, controls, paper and final hero remain responsive HTML/CSS. No WebGL renderer or external media service is needed by the visitor.

Two porcelain check keys on the day sheet depress. A raspberry tile carries the check on its underside; the camera follows it over the desk as 121 glazed tiles turn into the exact `botanical` artwork. At seven seconds the camera is square to the printing forme. Its tiles register with the real homepage cells before the artwork moves into the hero.

## Approved direction

Calm, tactile, creative. Existing forest `#315b43`, paper `#f3f4f0`, raspberry `#c22d63`, petal and chartreuse; MilesDane display / the site's current Neue Montreal UI. The palette and botanical composition come from `css/studio.css` and `js/mosaic.js`.

Candidates: task-to-mosaic transformation (selected because it demonstrates the product's distinguishing interaction); scattered tasks becoming a plan; pixel logo build-on.

Structure: one shot · task panel → earned fragments → botanical mosaic → live hero. Opening: product UI being used. Closing: the same artwork docks into the page, not a logo end card.

| Seconds | Beat |
| --- | --- |
| 0–3 | Close-up of the product's task panel; references and first-direction tasks complete. |
| 3–5.4 | Earned fragments travel from the checks into an expanded botanical composition. |
| 5.4–7.8 | Fragments settle into the exact homepage mosaic; “Your progress takes shape” appears. |
| 7.8–10 | Copy clears, artwork docks into the live hero, and the page is revealed. |

Signature: a completed task becomes colour. Background: slowly moving botanical paper light over a fixed-seed paper texture. Objects: glazed, soft-edged ceramic fragments with exposed clay undersides, printed cotton paper and a forest book-cloth edge. Text: sentence case, no added punctuation or highlight. The flat geometric version remains the media fallback. Camera: close-up to wide; the final move follows the mosaic to its actual page coordinates.

## Runtime

- `js/intro.js` owns preflight, timeline and cleanup; `css/intro.css` owns only intro styling.
- The original botanical generator is shared through `POS.mosaic.cells`, not copied.
- `assets/intro/botanical-press.webm` is requested only for an eligible intro. A single locally fetched blob makes it seekable on static hosts without byte ranges; skip/finish releases it. Data Saver, unsupported video and failed or late loads keep the lightweight geometric version.
- GSAP 3.12.5 is vendored at `assets/vendor/gsap.min.js`, including its copyright/license header; see https://gsap.com/standard-license/.
- Bang Motion by Bang Tutorial is MIT licensed: `bang-motion/LICENSE`. Only its architecture and techniques are adapted; its demo imagery and styles are not shipped.
- Plays once per tab (`personal-os:intro-seen` in session storage). Stored accounts, hash deep links, reduced-motion preferences and missing GSAP bypass it. No account data is written by the demo.
- Pause/Resume and Skip are always available; Escape skips, Space pauses, R restarts while active. Tab remains inside the introduction. Hidden tabs pause instead of finishing unseen. A reduced-motion change exits immediately.
- End/skip restores page interaction, clears temporary hero styles, restores focus, removes listeners and kills the timeline. Missing script/library fails open.

## Review

- `?intro=1` forces a replay even after this tab has seen it.
- `?intro=0` bypasses it.
- `?intro=1&debug=1` opens a paused review timeline and scrubber.
- `?intro=1&clean=1` opens paused without review controls for frame capture.
- `POS.intro.seek(seconds)` or `OPENER.seek(seconds)` seeks deterministically; `POS.intro.play()` resumes. `OPENER.DUR` is 10.
- Responsive stage: 1440×900 landscape or 600×1000 portrait. Resize rebuilds the timeline at the same playback position.

The existing homepage, copy, authentication and workspace are otherwise unchanged. The existing MilesDane Trial licensing restriction still applies.
