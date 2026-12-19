---
description: 'The two rendering backends: how an application picks one, what they share, where they differ, and what parity is checked against.'
---

# Canvas2D and WebGPU

Gesso paints through one of two backends. An app that says nothing gets
`'auto'`: WebGPU where the engine offers it, Canvas2D where it does not.
Canvas2D runs wherever a canvas does, which is everywhere, and is still
there to be asked for by name.

Which one drew is an implementation detail of a frame, not of your code.
Elements, layout, text, input, themes and components are the same either
way, and nothing in `gesso-components` asks which backend it is on.

## Choosing one

The backend is a host option, set once where the app is created. In the
worker configuration it travels to the render worker in the `init`
message; `renderRoot` does not choose:

```ts
// main.ts
createApp({
  renderWorker: () => new Worker(new URL('./app.render.worker.ts', import.meta.url), { type: 'module' }),
  renderer: 'canvas2d'
}).mount('#app');
```

Single-thread, the builder carries the same choice:

```ts
createSyncApp(AppRoot).renderer('canvas2d').mountSync('#app');
```

| Value        | What happens                                                                                             |
| ------------ | -------------------------------------------------------------------------------------------------------- |
| `'auto'`     | WebGPU where the engine has it, Canvas2D where it does not, decided without a word from you.             |
| `'canvas2d'` | The default. Draws immediately, on the app's canvas, with no adapter to ask for.                         |
| `'webgpu'`   | Asks for an adapter and a device. Falls back to Canvas2D when it cannot have them, and logs that it did. |

`'webgpu'` and `'auto'` differ in two things. `'webgpu'` asks for an
adapter even on an engine with no WebGPU at all, so that it can tell
you it did not get one; `'auto'` looks first and does not ask. Name
`'webgpu'` while developing against the GPU path, when a missing
adapter is a surprise you want to hear about.

That first difference is what keeps the default cheap where it cannot
pay off. `'auto'` checks for the WebGPU entry point synchronously, as
the app is built, so an engine that never shipped it is on Canvas2D
from the first frame with nothing skipped and nothing to unwind. Only
an engine that has the entry point goes on to ask for a device.

Asking for a device is asynchronous, so on that path the first frames
have nothing to draw with and are skipped. When the device arrives, the
surface is resized to the size the canvas already had and a repaint is
requested, so the first painted frame is the right size. A device lost
later falls back to Canvas2D on the next frame, on the same canvas: the
WebGPU path never takes the 2D context, which is what leaves it free.

## Knowing which one drew

Silent fallback means a broken GPU path can look like a working
Canvas2D one, so the backend is reported rather than assumed.

Every frame carries it. `renderer` is `'pending'` until the device
resolves, then the backend that painted:

```ts
createApp({
  renderWorker: () => new Worker(new URL('./app.render.worker.ts', import.meta.url), { type: 'module' }),
  onFrame: metrics => console.log(metrics.renderer, metrics.gpu)
}).mount('#app');
```

`metrics.gpu` splits the render phase into building the render list,
uploading buffers, and encoding and submitting. It is `null` when
Canvas2D drew, which is a second way of reading the same fact. The
[frame profiler](/tooling/frames-and-phases) shows `render` as one band
and does not break the GPU stages out.

Two smaller signals: the single-thread `GessoApp` exposes a
`rendererReady` promise that resolves with the backend that won, and GPU
validation failures and device loss reach `onError` with a source of
`renderer`, which is what stops them vanishing inside the worker.

## Where each backend runs

- **Canvas2D runs everywhere**, in a worker on an `OffscreenCanvas` and
  on the main thread, in every browser and all three system webviews.
- **WebGPU is dependable on Chromium**: Chrome and its relatives,
  WebView2, and CEF. WKWebView does not enable it by default and
  WebKitGTK does not ship it, so a desktop app targeting macOS and Linux
  system webviews cannot count on it.
- **WebGPU in a worker, on a transferred `OffscreenCanvas`**, is solid on
  Chromium and WebView2 and absent elsewhere.

That is the shape `'auto'` is built around. An application must never
fail to paint because a webview lacks WebGPU, and under `'auto'` it
cannot: the engines in the second and third bullets take the Canvas2D
branch before a device is ever requested.

## What is identical by construction

The two backends are not two renderers so much as two traversals with
one input. Everything that decides where a thing goes and what colour it
is happens before either of them:

- **One tree and one layout pass.** Both read the same `LayoutRecord`s.
  A box is computed once, whatever draws it.
- **One `PaintState`.** Colours, radii, borders, opacity, images,
  gradients and shadows are resolved from the node's props and theme in
  shared code, not per backend.
- **One shadow.** `boxShadows` means what CSS `box-shadow` means: an
  outer shadow is the node's rounded box grown by the spread, moved by
  the offset and blurred by a Gaussian whose standard deviation is half
  the blur radius, seen only outside the box; an `inset` one is the same
  shape inverted and seen only inside it. The first shadow in the list
  is on top. A shadow's colour may be a palette name. Canvas2D draws one
  with the canvas's own shadow, cast from a shape thrown outside the
  clip; WebGPU evaluates the blurred rounded rectangle in the fragment
  shader, one quad per shadow. The shapes, radii, colours and order are
  the same arithmetic on both.
- **One measurer, and one paragraph layout.** Line breaking, `maxLines`,
  ellipsis and baselines come from the same `layoutParagraph` for layout,
  for both renderers and for the editing caret. WebGPU measures on a
  separate 1x1 `OffscreenCanvas`, because a canvas holds one context, but
  it is the same measurer, which is what keeps line breaks identical.
- **One gradient placement.** `gradientPaint` maps a gradient's line or
  circle into the box and clamps its stops; Canvas2D adds the box origin
  and hands the result to `createLinearGradient`, WebGPU puts the same
  numbers in a storage buffer. Neither backend decides where the ramp
  runs.
- **One geometry for the parts an application does not draw itself**:
  scrollbar thumbs, `objectFit` rectangles, the focus and decoration
  shapes modifiers produce, and the inspector overlay.
- **One snapping rule.** Layout keeps its fractions, as Chrome's does,
  and what is painted lands on whole device pixels, as Chrome paints it:
  a background, a border, a clip, a picture and its rounded clip, and a
  decoration's box. A border's width, and a decoration ring's band,
  round down to whole device pixels, never below one. Both backends
  snap through `PixelSnap.ts`, and only under a plain translation: a
  node that is scaling or turning is drawn where layout put it, so its
  edges do not jump a pixel at a time.
- **One paint order**: outer shadows, background, inset shadows, image,
  border, decorations, children, the node's own text, then the
  decorations marked to come after children, then its scrollbars.
- **One clipping rule.** A node's own shadows, background, image, border
  and scrollbars are painted outside its clip; its children and its own
  text are clipped by it. Rounded clipping applies on both, including a
  rounded box inside another, and its curve is antialiased on both, as
  a filled rounded box's is (see [Rounded clip edges](#rounded-clip-edges)).
  Borders sit inside the box, as CSS draws them. Images clip to their
  box under `cover` and `none`.

The consequence is where parity bugs live: the only place the two
diverge is the traversal that turns records into draws, so a difference
between them is a bug in that traversal rather than a difference of
capability.

## Where they differ

| What               | Canvas2D                                                                              | WebGPU                                                                                                                                                |
| ------------------ | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Glyphs             | `fillText` per line, through the browser's own text stack                             | Clusters rasterised into a shared atlas, one instanced quad each, consecutive glyphs sharing a page drawn in one call                                 |
| Ligatures          | Formed by the font                                                                    | Not formed: clusters are drawn one at a time at prefix widths, so `fi` is an f and an i at the positions the ligature would have taken                |
| Sub-pixel text     | Whatever the platform does                                                            | Three phases per glyph baked into the atlas, and a run's origin snapped to a physical pixel, so spacing error stays under a third of a physical pixel |
| Text anti-aliasing | Drawn straight into the target                                                        | Sampled from a texture, so glyph edges never match at the sub-pixel level                                                                             |
| Subpixel text      | With `opaqueCanvas`, where the system draws it                                        | Never: glyphs come from a grayscale atlas                                                                                                             |
| Start-up           | Immediate                                                                             | Asynchronous: an adapter and a device, with frames before them skipped                                                                                |
| Failure            | Nothing to lose                                                                       | A device can be lost, and the runtime falls back on the next frame                                                                                    |
| Stage timings      | None: `render` is one number                                                          | `FrameMetrics.gpu` splits prepare, upload and encode                                                                                                  |
| Shadow blur        | The browser's blur, an approximation of the Gaussian                                  | The Gaussian evaluated analytically, so a soft edge's falloff can differ by a few percent of the shadow's colour                                      |
| Gradient banding   | Whatever the browser draws                                                            | Gradients and shadows dithered by under half a level, so a long, subtle ramp does not step; a flat fill is left exact                                 |
| Partial redraws    | The rectangles a frame's changes cover, when no box moved; the canvas keeps the rest  | The same rectangles, drawn into a texture the renderer keeps, which is copied to the screen on every frame that draws                                 |
| Backdrop blur      | `backdropBlur` blurs what is behind the box, where the node is drawn onto the surface | Not drawn: the node is painted as if it were unset, so what is behind shows through sharp                                                             |

`backdropBlur` is the one property one backend draws and the other does
not. Canvas2D copies the pixels already behind the node out of the
surface and draws them back through a blur, clipped to the node's box
and corners, before the node's own background. WebGPU draws a frame as
one pass of instanced quads and has no pass that reads back what it has
drawn, so it draws the node without the blur. Canvas2D does the same
inside an opacity group of an ancestor, a scroll layer or a kept
(`rasterize`) subtree, because the canvas those draw into holds the
subtree alone and there is nothing behind the node in it. In each of
those cases the panel's translucent background still tints what is
behind it; only the blur is missing, so a design should still read
without it.

Both draw a frame in part when they can. They clear and draw again only
the rectangles the changed nodes cover: a caret blink, a hover tint or a
fading scrollbar costs one control, not the screen. A box that moved is
drawn where it was and where it is, so a spinner turning, a label that
grew, a row recycled by a scrolling grid, or a tooltip or a list that
opens or closes costs about its own size. A node lifted over the page is
drawn again over whatever it covers, and where it was when something
carried it away. Any change they cannot hold in rectangles (a resize, a
theme, a full layout, damage over half the surface) draws the whole
frame. The rectangles are the same on
both, worked out by one piece of code from the same changes.

A 2D canvas keeps its pixels between frames, so Canvas2D draws over
the last frame where it is. A WebGPU swap chain hands back a texture
that holds nothing known, so WebGPU draws every frame into a texture of
its own, which keeps it, and copies that to the screen: one copy of the
whole surface on every frame that draws, a whole frame too. Changes far apart are drawn apart, each under the
scissor of its own box, unless one box over all of them adds less than
a quarter of the surface. A frame with nothing to draw does not touch
the screen at all.

`Canvas2DRendererOptions.dirtyRects: false` and
`WebGPURendererOptions.dirtyRects: false` turn this off.

Two things are the same on both and are worth stating because a reader
looking for a difference will otherwise assume one:

- **Both cull before they draw.** Both skip subtrees outside the
  region they draw, so cost follows what is on screen rather than what
  exists. A subtree is culled by where it may paint, not by its box:
  that takes in children that reach past a parent that doesn't clip,
  and each node's outer shadows, so a card just off screen still casts
  its shadow on.
- **Both place a row a hundred million pixels down on its pixel.** The
  GPU keeps positions in 32-bit floats and so does Skia, under Canvas2D,
  and either alone would round a row of a five-million-row list to the
  nearest eight pixels. WebGPU applies the scroll offset in JavaScript
  before a position becomes a float. Canvas2D holds any translation of
  a million pixels or more in a double and adds it to each coordinate
  before the call reaches the canvas, so what the canvas is given is the
  small number the two cancel to. Below a million pixels it changes
  nothing.

## Rounded clip edges

A box with `borderRadius` and `overflow` `hidden` or `scroll` cuts its
children along its rounded inner edge. WebGPU works out each pixel's
coverage of that edge in the shader. Canvas2D asks the canvas's own
`clip()`, and whether that is antialiased is up to the browser: WebKit's
is, and so is Chrome's on a canvas the GPU draws. Chrome cuts the curve
hard on a canvas the CPU draws: the tiles, kept rasters, opacity groups
and scroll layers the renderer makes for itself, and the frame itself
where Chrome has no GPU, as in headless Chrome rendering an agent's
picture. There a circle cut from a red child came out a staircase, 2
colours on its edge beside the 164 of the same circle filled.

The renderer asks each kind of canvas once, by clipping a small circle
and reading it back. Where the answer is a hard edge, it clips the
children by the rectangle and blends the four corners afterwards: each
corner's pixels are read before the children draw, and once they have
drawn, the corner becomes the children through the clip's coverage plus
what was there before through the rest. The coverage is the canvas's own
antialiased fill of the rounded path, so the cut edge lands on the same
pixels as the box's background. Where the canvas clips smoothly already,
nothing changes.

The cost follows the corners, not the box: four reads, four writes and a
few small draws per rounded clip, about 0.1 ms in headless Chrome for a
12 px corner at 2x. A box turned by a transform, a canvas a cross-origin
image has tainted, and a display list are still clipped hard.
`pnpm check:clip-edges` compares the two circles in Chrome.

## Subpixel text

A browser draws a page's text with subpixel (LCD) antialiasing on
Windows and Linux, which uses each pixel's red, green and blue parts as
three thinner pixels. It draws text into a 2D canvas that way only when
the canvas is opaque. Gesso's canvas is see-through by default, so its
text is grayscale there, and a little lighter than the page's. macOS
has drawn no subpixel text since 10.14, so there the two look the same.

`createApp({ opaqueCanvas: true })`, or `.opaqueCanvas()` on
`createSyncApp`, asks for the canvas opaque. Measured in Chrome on Linux,
the same black-on-white line had 1,539 colour-fringed pixels of 1,794
inked ones as page text, on an opaque canvas, and on an opaque canvas a
worker draws into; on a see-through canvas it had none.

It costs three things:

- **What nothing paints is black,** not the page behind the canvas.
  The application's root should paint a background.
- **Text is drawn every frame.** Text that has not changed is normally
  copied from a canvas it is kept in, and scrolled content from a layer.
  Those canvases are see-through, so a copy from one is grayscale. On
  an opaque canvas Canvas2D keeps neither and draws the glyphs instead.
  Scrolling a list of 300 lines in Chrome on macOS, about 25 of them on
  screen, the render phase took a median of 0.9 ms a frame see-through
  and 1.0 to 1.2 ms opaque. The cost grows with how much text a frame
  draws again. Over a 640 by 600 table of about 270 texts in four
  families, with a bar moving across the top so that every frame is
  drawn whole, keeping text took 1.22 ms a frame against 1.44 drawn
  directly in Chrome 157, and 2.05 against 2.77 in Safari 27, both on
  macOS at 2x. Changing one row's background a frame, which draws that
  row again, was 0.60 against 0.63 in Chrome and 0.98 against 1.13 in
  Safari.
- **Some text is still grayscale.** Text inside an opacity group, or in
  a subtree kept with `rasterize`, is drawn into a see-through canvas
  first. WebGPU draws every glyph from a grayscale atlas, so the option
  changes nothing there.

## What parity means, and how it is checked

Parity here is a specific claim: the same tree, laid out once, produces
the same draws in the same order on both backends, with the same boxes,
colours, opacities, radii, border widths and clips. Text positions are
compared to within half a pixel, because the WebGPU path snaps a run's
origin to a physical pixel and Canvas2D does not. Everything else has to
match exactly.

Two checks stand behind it, because the two failure modes are different.

**Draw-set parity, in vitest.** `RendererParity.spec` runs fourteen
trees through both paths, decodes the Canvas2D call log and the WebGPU
render list into the same ordered list of draws in screen space, and
asserts the lists are equal. The trees are the ones the differences were
found in: children under fragments, plain and `zIndex`-ordered; a rounded
`overflow: hidden` card clipping a spilling child and an image; every
`objectFit`; linear and radial gradients; a scrolled list with a sticky
header and an overlay above it; nested scrollers; translated, scaled,
rotated and nested-opacity subtrees; a text selection and find matches
across two paragraphs; a grid.

**Pixel parity, in a browser.** No shader, scissor or texture bug is
visible to vitest, which reaches the render-list builder and stops. The
playground's compare route feeds one graph and one layout pass to both
backends side by side, reads both frames back, and counts pixels whose
channels differ. `pnpm parity:webgpu` drives that route in headless
Chrome with WebGPU on software rasterisation and fails on the counts. A
machine whose headless Chrome has no adapter fails saying so rather than
passing vacuously.

The gate has two thresholds, and the second is the one that matters. A
pixel differing by more than 48 per channel is anti-aliasing, and those
are allowed up to a small fraction of the frame; a pixel differing by
more than 160 is covered on one backend and empty on the other, which
anti-aliasing never produces. Recorded evidence for the sensitivity: a
one-pixel change to the rounded-rect distance function fails, and a
one-pixel edge shift fails with thousands of gross pixels.

**What the pixel gate does not cover.** Text boxes are masked out of the
comparison, deliberately, because `fillText` into a canvas and a sampled
texture cannot agree at the sub-pixel level. So the pixel numbers are
evidence about fills, borders, clips, gradients and images, and not about
glyphs; the glyphs have been judged by screenshot on the compare route,
which is a weaker instrument. Only Latin text at one device pixel ratio
has been looked at, and every reading was taken on Chromium.

## Choosing, honestly

**Take the default unless you have a reason.** `'canvas2d'` paints
immediately, cannot lose a device, and runs the same everywhere. On
Chromium on Linux, in the render worker, the Tidepool demo's first painted
frame landed at 598 and 689 ms under `'auto'` against 428 and 508 ms
pinned to Canvas2D, so the adapter and the pipelines cost something like
130 to 180 ms of cold start. Until that frame the canvas is empty rather
than wrong.

**Ask for `'auto'` when you want the GPU path where it exists.** It is
the ceiling with room left in it, and on a screen of shapes and text it
is at parity or better. On a screen dense with pictures it is currently
behind, and by enough to feel while scrolling: Canvas2D keeps a copy of
each still at the size it is drawn, and the WebGPU texture cache uploads
one at the source's own size, so an image shown much smaller than it was
decoded is sampled down on every frame with no mip chain under it. Tidepool
noticed it first, on a home screen holding around ninety covers.

**WebGPU is not currently a speed win on these screens.** Measured in the
render worker in Chromium, on the framework playground: scrolling a
100,000-row list, WebGPU rendered a frame in 0.62 ms (prepare 0.44,
upload 0.00, encode 0.18) against Canvas2D's 0.58 ms; with the glyph
atlas in place, 0.50 ms against 0.43 to 0.46. That is parity within
sampling noise. The cost on both is walking the tree, and the GPU work is
a fifth of it, so a screen whose expense is the traversal will not get
cheaper by changing backend. The default is not a claim about frame
cost. It is that the GPU path is the one with room left in it, and that
an application should be on it wherever it runs at all.

**Do not condition application behaviour on the backend.** The fallback
is silent by design, and code that assumed the GPU would win is code that
breaks on the machine that matters.

## Why this page has no live example

The site's embed mounts an app with no `renderer` option, so every
canvas on this site is drawn by whichever backend `'auto'` picked in
your browser: WebGPU on Chrome, Canvas2D on Safari and Firefox. The
option belongs to the host rather than to the worker, so a page cannot
offer a backend switch without changing the site's own shell. A toggle that flipped a label while the same backend kept drawing
would be worse than none, and on a reader's Safari or Firefox even a
working switch would fall back and show Canvas2D twice.

The checks live in this repository instead: `RendererParity.spec` under
`pnpm test:run`, and `pnpm parity:webgpu` against the playground's
compare route, which is also viewable by hand at `#renderers/compare` with the
playground running.

## Next

[Frames and phases](/tooling/frames-and-phases) is where the render
phase these backends share shows up, and where `FrameMetrics.gpu` is read.
