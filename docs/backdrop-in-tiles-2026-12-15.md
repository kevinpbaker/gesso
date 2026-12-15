# A frosted box on a board blurred the app, 2026-12-15

On a Mockz board, every frame in an install-prompt state showed the editor's own left panel behind its scrim, dimmed and blurred, instead of the sign-in page under it. The scrim is HighGuide's `.home-screen-prompt-backdrop`: `rgba(0, 0, 0, 0.6)` with `backdrop-filter: blur(2px)`, drawn in budsense-mockz as a box with `backdropBlur={2}`.

## Cause

`Canvas2DRenderer.paintBackdrop` copies the pixels behind a box and draws them back through a blur. It chose where to copy from by the walk's depth:

- inside an opacity group, a scroll layer or a kept subtree, it read that canvas;
- anywhere else, it read the surface: the app's whole canvas.

A surface's tiles (a board's content, and its `surfaceLive` subtrees) are walked into tile canvases of their own, with every depth at 0. So a frosted box in a tile read the app's canvas, at the tile's device pixels. On a board those pixels are the app around the board, such as the left panel. The tile then drew that copy under the scrim.

## Fix

`fix(canvas2d): a frosted box in a surface's tile blurs the tile, not the canvas`. In tile mode, `paintBackdrop` now reads the canvas the tile is drawn into, as it already did for groups and layers. A tile holds only its own square, so a blur at a tile's edge reads no further than that edge. With a 2 px blur, no seam shows in the board.

A context that only records (a live subtree sent as a display list) still has no pixels to read and no `filter`. There, the box is drawn over a sharp backdrop, as before.

## Checks

- A new spec in `Canvas2DRenderer.surface.spec.ts` puts a frosted box over a frame in a surface's content. It checks that the copy reads the tile's canvas and never the surface's. It fails on the old code.
- `npx vitest run src/rendering` in `packages/core`: 813 passed, 1 skipped. `tsc --noEmit` passes.
- Mockz on this Gesso, in headless Chromium with SwiftShader, budsense Workbench "Sign In Quiet": the prompt frames now show the sign-in page dimmed and blurred behind the card. Before, they showed the editor's left panel. The shots are in `~/.cache/scrim/shots` (`before-a-prompt.png`, `after-a-prompt.png`, `after-b-phone-close.png`).
