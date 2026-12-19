---
description: 'Viewport: pan and zoom a surface larger than its box, such as a plan or a board, while what is on it stays pressable.'
---

# Viewport

`Viewport` pans and zooms a surface that is larger than its box: a floor
plan, a board, a diagram, a sheet of parts to cut. The content is laid
out once at its own size and drawn through a camera, so it stays what it
was at any zoom: buttons press, text selects and a
[canvas editor](/interaction/canvas-editing) edits.

<LiveExample id="viewport" height="460" />

<<< @/src/examples/ViewportExample.tsx#viewport

The example is the studio's floor plan. Hold `Ctrl` (or `Cmd`) and turn
the wheel, or pinch, to zoom about the pointer; the wheel alone pans.
Drag the floor to pan. A wheel is a button, so a press on one picks it
instead of panning. Press the minimap to jump, and use the controls in
the bottom left to zoom, go back to 100% or fit.

## The props that matter

| Prop              | Type                                             | Default    | What it does                                                         |
| ----------------- | ------------------------------------------------ | ---------- | -------------------------------------------------------------------- |
| `content`         | `UiChild`                                        | required   | What is looked at, laid out at the content's size.                   |
| `contentWidth`    | `number`                                         | required   | The content's width, in its own units.                               |
| `contentHeight`   | `number`                                         | required   | The content's height, in its own units.                              |
| `camera`          | `ViewportCamera`                                 | none       | Where it looks, when the application owns that.                      |
| `defaultCamera`   | `ViewportCamera`                                 | fitted     | Where it starts, when the viewport owns the camera.                  |
| `onCameraChange`  | `(camera: ViewportCamera) => void`               | none       | Called with the camera as the person pans and zooms.                 |
| `minZoom`         | `number`                                         | `0.1`      | The farthest out it zooms.                                           |
| `maxZoom`         | `number`                                         | `4`        | The farthest in.                                                     |
| `panOnBackground` | `boolean`                                        | `true`     | Whether a drag on the background pans. Read once.                    |
| `minimap`         | `boolean`                                        | `false`    | Draws the whole content small in the bottom-right corner. Read once. |
| `minimapPaint`    | `(surface: PaintSurface, scale: number) => void` | a block    | Draws the content in the minimap, in content units times `scale`.    |
| `controls`        | `boolean`                                        | `false`    | Draws −, the zoom, + and Fit in the bottom-left corner. Read once.   |
| `label`           | `string`                                         | `'Canvas'` | The viewport's name.                                                 |

A `ViewportCamera` is `{ x, y, zoom }`: the point of the content at the
viewport's top-left corner, in the content's units, and the zoom, 1 for
100%.

## Moving around

| How                              | What it does                                   |
| -------------------------------- | ---------------------------------------------- |
| Mod or Ctrl and the wheel, pinch | Zooms about the pointer                        |
| The wheel, two fingers           | Pans; Shift with a mouse's one wheel, sideways |
| Drag on the background           | Pans                                           |
| Middle-button drag               | Pans, wherever it starts                       |
| Space and drag                   | Pans, wherever it starts, while focused        |

A drag that starts on something of the content's own (a button, a field,
an editor: anything between the press and the viewport that takes focus)
is left to it, so an editor's shapes still move when they are dragged.
The middle button and Space pan from anywhere, for content that takes
every press.

The camera keeps at least a little of the content in view however far it
is panned, and a zoom stays between `minZoom` and `maxZoom`.

## Fitting

With no camera given, the viewport starts with the whole content in
view, centred with a little room around it, and never enlarged past
100%: a small diagram is shown at its size rather than blown up to fill
the window. While the view is that fit, it fits again as the viewport or
the content changes size, so it follows the window; once the person
pans or zooms, it stays where they put it. `1` and the Fit button go
back to the fit.

## Minimap and controls

`minimap` draws the whole content small in the bottom-right corner, at
most 160 pixels on its longer side, with the part in view outlined; a
press or a drag on it moves the view there. What it shows of the content
is `minimapPaint`'s to draw, in content units times the scale it is
given. Without it the content is a plain block.

<<< @/src/examples/ViewportExample.tsx#plan

`controls` draws −, the zoom as a percentage, + and Fit in the
bottom-left corner. The percentage goes back to 100%.

## Keyboard and focus

The viewport takes focus. Its keys are its own only while it has focus
itself, so what is inside it (a field, an editor) keeps its arrows.

| Key             | What it does                   |
| --------------- | ------------------------------ |
| Arrows          | Pans 40 pixels, 200 with Shift |
| `+` or `=`, `-` | Zooms a step in or out         |
| `0`             | Zooms to 100% about the middle |
| `1`             | Fits the whole content         |
| `Space`, held   | Lets a drag pan from anywhere  |

The steps are a browser's, from 10% through 100% to 800%, kept within
`minZoom` and `maxZoom`. With the default `maxZoom` of 4 they stop at
400%.

## The camera helpers

`fitCamera(frame)`, `zoomCameraAt(camera, at, factor, frame)` and
`clampCamera(camera, frame)` are the viewport's own arithmetic, for an
application that owns the camera and gives commands of its own ("Zoom to
selection", a menu's Fit). A `ViewportFrame` is the content's size, the
viewport's size on screen and the zoom limits.

## Screen readers

- The viewport is a `group` named by `label` and described by its zoom,
  such as "Zoom 125%". What is inside it announces itself as usual.
- The zoom controls are a `group` named "Zoom" of `button`s. The
  percentage button is named for the zoom and what it does.
- The minimap is for the pointer only. From the keyboard, the arrow
  keys and `1` do what it does.

## At a small width

The camera fits the content to whatever box the viewport has, so at
340 px the whole floor shows at a small zoom, and the reader zooms in to
press a wheel. The minimap is at most 160 px on its longer side; on a
narrow screen, leave it off and keep the controls.

## When to use something else

- Content that is only taller than its box: [ScrollArea](/components/scroll-area).
- Drawing and moving shapes on the surface, not only looking at it:
  [Canvas editing](/interaction/canvas-editing), inside a viewport.

## Next

[StatusBar](/components/status-bar) is the strip along the bottom of an
app window, often under a viewport.
