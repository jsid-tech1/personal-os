# Progress takes shape

Open **[Progress Takes Shape.blend](Progress%20Takes%20Shape.blend)** in Blender 5.3. Choose the camera view (`Numpad 0` if needed), jump to the start (`Shift` + `←`), and press `Space`. The 240-frame shot runs at 24 fps; the timeline markers identify the two presses, flight, print registration and handoff.

The website plays the studio footage once per tab. `/?intro=1` replays it; `/?intro=1&debug=1` opens the timeline paused for scrubbing. Skip, reduced motion, dark appearance and phone layout are handled by the website.

For a standalone screening, double-click [`index.html`](index.html) beside [`Progress Takes Shape.webm`](Progress%20Takes%20Shape.webm). It loops the full native ten-second master. Space or tap pauses; R restarts. Add `?debug=1` to scrub. This copy does not require the website or a server.

## Edit or rebuild

The master includes editable type, packed fonts, a camera rig, two animated keycaps, six tile glazes and the product's 121 botanical cells. The hero check is on the underside of the object named **Hero · the travelling check**. To change the studio motion, edit the master and render the web plate. To regenerate the master from the site's design system, run the build script first; that step replaces the generated `.blend`.

From the repository root, with Blender 5.3 and Node on the path:

```sh
blender -b --factory-startup --python-exit-code 1 --python motion/build_intro.py
blender -b "motion/Progress Takes Shape.blend" --python-exit-code 1 --python motion/render_intro.py -- web assets/intro/botanical-press.webm
blender -b "motion/Progress Takes Shape.blend" --python-exit-code 1 --python motion/render_intro.py -- screening "motion/Progress Takes Shape.webm"
```

For a small set of stills, replace `web assets/intro/botanical-press.webm` with `proof test-results/intro-proofs`. No build tools are needed to view the finished site.

The native master has its own closing type and paper studio. The web render removes that collection, keeps the feathered shadows in the alpha channel, and ends at frame 181. GSAP matches the overhead grid to the real DOM mosaic, then docks it into the live homepage over the remainder of the ten seconds. The `.blend` and build scripts stay outside the site's published assets.
