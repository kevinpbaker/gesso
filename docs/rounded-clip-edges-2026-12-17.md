# A rounded overflow clip's edge was a staircase in Chrome, 2026-12-17

Found while drawing Mockz's editor as mocks: a mock's rounded loading arch, clipped with `overflow="hidden"`, showed a stepped edge. The real editor's arch is drawn another way and was smooth.

## Cause

`Canvas2DRenderer` clips a box's children with `traceRoundedRect` and `clip()`. Whether Canvas 2D antialiases a clip is the engine's choice. Measured in Chromium 159 with an 8 × 8 circle clipped, filled and read back:

| Canvas                                                 | Clip edge |
| ------------------------------------------------------ | --------- |
| A page's `<canvas>`                                    | smooth    |
| `OffscreenCanvas`, drawn by the GPU                    | smooth    |
| `OffscreenCanvas` with `willReadFrequently` (CPU)      | hard      |
| Any `OffscreenCanvas` in Chrome with no GPU (headless) | hard      |

The renderer asks for every canvas of its own with `willReadFrequently`: surface tiles, kept rasters, opacity groups and scroll layers. So a board's mocks (drawn in tiles) and every picture an agent renders in headless Chrome had hard clips. A 120 px circle cut from a red child showed 2 colours on its edge. The same circle filled as a rounded box showed 164. WebKit antialiases clips, and the WebGPU renderer computes clip coverage per pixel, so both were smooth.

## Fix

`fix(canvas2d): a rounded overflow clip's edge is antialiased where Chrome cuts it hard`, in `canvas2d/CoveredClip.ts`.

- The renderer probes each kind of canvas once: the frame's, and its own. It clips a small circle and reads it back.
- On a canvas that clips hard, the children are clipped by the rectangle. Before they draw, each rounded corner's square is read with `getImageData`. After they draw, and before anything outside the clip, each corner becomes `after × coverage + before × (1 − coverage)`. The canvas does the blend in premultiplied colour: `destination-in` through the coverage, then `lighter` with the before-picture cut by `destination-out`. The coverage is the canvas's own antialiased fill of the same rounded path, so the edge matches the box's background.
- One pair of scratch canvases serves all clips. The coverage is kept between clips of the same shape, so a list of identical cards fills it once.
- Unchanged: a canvas that clips smoothly (WebKit, GPU Chrome), a box under a turning or skewing transform, a tainted canvas, and a context with no pixels (a display list).

Other options weighed:

- A masked layer for the whole box (`PaintTarget.beginMaskedLayer`): its cost follows the box's area, and it would have to stand in for the frame for everything inside it (surfaces, scroll layers, backdrop reads, damage).
- Walking the children again for each corner: the walk has side effects (the lifted pass, surfaces, scroll layer upkeep) that a second walk would repeat.
- Copying the corners with `drawImage` of the target: Chrome then copies the whole target on its next draw.

## Cost

Headless Chromium 159, an 800 × 600 surface at 2x, a scroll view of 400 cards (96 px high, `borderRadius` 12, `overflow="hidden"`, an art box and two lines of text). 150 frames scrolled 7 px each. Each frame's time includes a flush of the canvas. Best of 3 runs:

| Case                                                                | Before  | After                      | Covered clips a frame |
| ------------------------------------------------------------------- | ------- | -------------------------- | --------------------- |
| Software Chrome, cards drawn into the frame (`scrollLayers: false`) | 0.70 ms | 1.35 ms                    | 6.4                   |
| Software Chrome, scroll layers (default)                            | 0.85 ms | 0.94 ms (median 0.7 → 0.8) | 1.2                   |
| GPU Chrome, cards drawn into the frame                              | 1.59 ms | 1.61 ms                    | 0                     |
| GPU Chrome, scroll layers                                           | 5.19 ms | 5.34 ms (median 5.1 → 5.2) | 1.1                   |

So about 0.1 ms per covered clip with 12 px corners at 2x: about 0.06 ms to read the corners (most of it the canvas flushing its pending draws) and 0.05 ms to blend them. On the GPU, the frame's clips are already smooth and cost nothing; only the CPU scroll layer pays, for the cards it paints. A circle's corners are the whole box, so a 120 px avatar costs more than a card.

The node `*.budget.spec.ts` files and `OverflowClip.conformance.spec.ts` run against canvas doubles, which have no pixels to read. There the probe answers "smooth", the path is never taken, and they are unchanged.

## Checks

- `pnpm check:clip-edges` (new, in CI): headless Chrome draws the clipped circle beside the filled one, into the frame and into an opacity layer, at 1x and 2x. Before: the edges were up to 140 levels apart on 409 pixels (1x frame). After: up to 8 levels on 3 pixels, 143 colours on the clipped edge against 164 on the filled one.
- `CoveredClip.spec.ts` (new): on a canvas whose clips read back hard, the children are clipped by the rectangle, the four corners are read before the children draw, and each is blended with `destination-in` then `lighter` after. On a canvas whose clips read back soft, the rounded clip stays. The first three fail on the old code.
- Mockz picks this up after its Gesso pin is bumped (`pnpm gesso:pin`).
