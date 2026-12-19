---
description: 'Choose the rendering backend, Canvas2D or WebGPU, know which one drew a frame, and see what differs between them.'
---

# Canvas2D and WebGPU

Gesso draws a frame with one of two backends. Canvas2D is the default
and runs wherever a canvas does. WebGPU runs where the engine offers it,
when you ask for it. Your elements, layout, text, input, themes and
components are the same on both, so the choice is one option on the
host and nothing in your components.

<LiveExample id="renderers" height="160" />

<<< @/src/examples/RenderersExample.tsx#details

The site creates its examples with no `renderer` option, so this panel
says Canvas2D in every browser. The second line says whether your
browser would let `'auto'` try WebGPU.

## Choosing one

The backend is a host option, set where the app is created. In the
worker configuration it travels to the render worker when the worker
starts, and `renderRoot` has no say:

```ts
// main.ts
createApp({ renderer: 'auto' }).mount('#app');
```

In the single-thread configuration the builder takes it:

```ts
createSyncApp(AppRoot).renderer('auto').mountSync('#app');
```

| Value        | What happens                                                                                           |
| ------------ | ------------------------------------------------------------------------------------------------------ |
| `'canvas2d'` | The default. Draws from the first frame, on the app's canvas, and never asks for a GPU adapter         |
| `'auto'`     | WebGPU where the engine has the WebGPU entry point, Canvas2D where it does not                         |
| `'webgpu'`   | Asks for an adapter and a device even where the engine has no entry point, and logs when it falls back |

`'auto'` checks for the WebGPU entry point synchronously, as the app is
built. An engine without it is on Canvas2D from the first frame, with
nothing to undo. Name `'webgpu'` while you work on the GPU path, when a
missing adapter is something you want to hear about.

On the GPU path, asking for a device is asynchronous, so the frames
before it arrives have nothing to draw with and are skipped. When the
device arrives, the surface takes the canvas's current size and a
repaint follows, so the first painted frame is the right size. If the
device is lost later, the next frame falls back to Canvas2D on the same
canvas.

## Knowing which one drew

A fallback is silent, so a broken GPU path can look like a working
Canvas2D one. Read the backend from the frames instead of assuming it:

| Signal                           | What it says                                                                                  |
| -------------------------------- | --------------------------------------------------------------------------------------------- |
| `FrameMetrics.renderer`          | `'pending'` until a device arrives, then `'canvas2d'` or `'webgpu'`: the backend that painted |
| `FrameMetrics.gpu`               | The WebGPU render phase split into prepare, upload and encode; `null` when Canvas2D drew      |
| `GessoApp.rendererReady`         | Single-thread only: a promise of the backend that won                                         |
| `onError` with source `renderer` | A GPU validation failure or a lost device                                                     |

The shell gets the metrics through `onFrame`. A component in the render
worker gets the same objects from `FrameService.frames`, which is what
the example reads. See [frames and phases](/tooling/frames-and-phases)
for the rest of a frame's numbers.

## Where each backend runs

- **Canvas2D runs everywhere:** in a worker on an `OffscreenCanvas` and
  on the main thread, in every browser and all three system webviews.
- **WebGPU is dependable on Chromium:** Chrome, WebView2 and CEF.
  WKWebView does not turn it on by default and WebKitGTK does not ship
  it, so a desktop app on macOS or Linux system webviews cannot count on
  it.
- **WebGPU in a worker** is solid on Chromium and WebView2, and absent
  elsewhere.

Under `'auto'` an app never fails to paint because a webview lacks
WebGPU: those engines take the Canvas2D branch before a device is
requested.

## What both backends share

The two backends are two ways to walk one set of results. Everything
that decides where a thing goes and what colour it is happens before
either runs:

- **One tree and one layout pass.** A box is computed once, whatever
  draws it.
- **One paint state.** Colours, radii, borders, opacity, images,
  gradients and shadows are resolved in shared code. A `boxShadows`
  entry means what CSS `box-shadow` means on both.
- **One text measurer and paragraph layout,** so line breaks, `maxLines`,
  ellipsis and baselines match.
- **One paint order and one clipping rule.** Outer shadows, background,
  inset shadows, image, border, decorations, children, text, the
  decorations that come after children, then scrollbars. A node's
  children and text are clipped by it; its own background and border
  are not.
- **One pixel snapping rule.** Layout keeps fractions, and what is
  painted lands on whole device pixels, except on a node that is
  scaling or turning.
- **Partial redraws.** Both draw again only the rectangles a frame's
  changes cover, worked out by the same code, and skip subtrees outside
  them. A resize, a theme change or damage over half the surface draws
  the whole frame.

So the only place the two can differ is the walk that turns those
results into draw calls. A difference between them is a bug there, not
a missing capability.

## Where they differ

| What                | Canvas2D                                                                                     | WebGPU                                                                             |
| ------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Start-up            | Immediate                                                                                    | An adapter and a device first; frames before them are skipped                      |
| Failure             | Nothing to lose                                                                              | A device can be lost; the next frame falls back to Canvas2D                        |
| Stage timings       | None: `render` is one number                                                                 | `FrameMetrics.gpu` splits prepare, upload and encode                               |
| Glyphs              | `fillText`, through the browser's own text stack                                             | Clusters rasterised into a shared atlas and drawn as quads                         |
| Ligatures           | Formed by the font                                                                           | Not formed: `fi` is an f and an i                                                  |
| Subpixel (LCD) text | With `opaqueCanvas`, where the system draws it                                               | Never: the atlas is grayscale                                                      |
| Shadow blur         | The browser's blur, close to a Gaussian                                                      | The Gaussian worked out in the shader, so a soft edge can differ by a few percent  |
| Gradient banding    | What the browser draws                                                                       | Dithered by under half a level, so a long, subtle ramp does not step               |
| Rounded clips       | The canvas's own `clip()`; where that cuts hard, the renderer blends the four corners itself | Coverage worked out per pixel in the shader                                        |
| Kept frame          | The canvas keeps its pixels between frames                                                   | Draws into a texture it keeps and copies it to the screen on each frame that draws |

`Canvas2DRendererOptions.dirtyRects: false` and
`WebGPURendererOptions.dirtyRects: false` turn partial redraws off.

## Subpixel text and `opaqueCanvas`

On Windows and Linux a browser draws page text with subpixel (LCD)
antialiasing, but draws text into a 2D canvas that way only when the
canvas is opaque. Gesso's canvas is see-through by default, so its text
is grayscale and a little lighter than the page's. macOS draws no
subpixel text, so there the two look the same.

`createApp({ opaqueCanvas: true })`, or `.opaqueCanvas()` on
`createSyncApp`, asks for an opaque canvas. It has three costs:

- **What nothing paints is black,** so the app's root must paint a
  background.
- **Text is drawn every frame.** Canvas2D normally copies unchanged
  text from a kept, see-through canvas, and a copy is grayscale. On an
  opaque canvas it draws the glyphs instead, which costs more as more
  text is redrawn.
- **Some text stays grayscale:** text inside an opacity group or a
  `rasterize` subtree, and all text under WebGPU.

## How parity is checked

Two checks, because there are two ways to break:

- **The same draws, in vitest.** `RendererParity.spec` runs a set of
  trees through both backends (fragments, `zIndex`, rounded clips,
  every `objectFit`, gradients, a sticky header, nested scrollers,
  transforms, a selection, a grid) and asserts that both produce the
  same draws in the same order, with text positions within half a pixel.
- **The same pixels, in a browser.** `pnpm parity:webgpu` draws one
  layout with both backends side by side in headless Chrome and fails
  when too many pixels differ. Text boxes are masked out, because
  `fillText` and a sampled texture never agree at the subpixel level,
  so this check covers fills, borders, clips, gradients and images. The
  route is `#renderers/compare` in the playground.

## Which one to use

- **Keep the default unless you have a reason.** Canvas2D paints at
  once, cannot lose a device, and is the same everywhere.
- **Use `'auto'` to draw with the GPU where it exists.** It costs a slower
  first frame while the adapter and pipelines start. On a screen full
  of pictures it is behind today: it samples each image down from its
  decoded size on every frame, where Canvas2D keeps a copy at the size
  it is drawn.
- **Never change app behaviour on the backend.** The fallback is silent
  by design, and code that counts on the GPU breaks on the machine
  that does not have it.

## Next

[Painting your own content](/rendering/painting): drawing a chart or a
shape yourself, on whichever backend the app has.
