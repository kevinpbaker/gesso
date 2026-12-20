---
description: 'Named pictures drawn off the render worker: definePictures, the picture worker, Picture, and what is drawn when.'
---

# Pictures on a picture worker

A picture is a component that draws something heavy and still: a chart,
a flow step, a thumbnail of a screen. On the render worker, each one
built and drawn in a task holds up input and frames. A picture worker
draws them on a thread of its own, and the render worker shows the
bitmaps it sends back.

## Name the pictures

Put the picture components in a file of their own and name them:

```ts
// pictures.ts
import { definePictures } from 'gesso-framework';
import { FlowStep } from './FlowStep';
import { Thumbnail } from './Thumbnail';

export const pictures = definePictures({ FlowStep, Thumbnail });
```

A picture's inputs cross threads, so they must be plain data: numbers,
strings, arrays and plain objects. Do not give functions or observables.

## Start the picture worker

The picture worker's entry draws the pictures it is asked for:

```ts
// app.picture.worker.ts
import { pictureRoot } from 'gesso-framework';
import { pictures } from './pictures';

pictureRoot(pictures);
```

The page starts it beside the render worker:

```ts
createApp({
  renderWorker: () => new Worker(new URL('./app.render.worker.ts', import.meta.url), { type: 'module' }),
  pictureWorker: () => new Worker(new URL('./app.picture.worker.ts', import.meta.url), { type: 'module' })
});
```

The page gives each worker one end of a channel, so the picture worker
and the render worker talk directly.

## Show a picture

```tsx
<Picture of="FlowStep" inputs={{ title: step.title, color: step.color }} width={240} height={160} />
```

- A picture is drawn when it is laid out and in view, or within 400
  pixels of the view. One that leaves the view before its turn is not
  drawn.
- Pictures in view are drawn before pictures near it.
- A picture is drawn at its laid-out size in device pixels, in the theme
  where it was placed, the shell's color scheme, and the fonts that the
  application declared (`useFonts`).
- A picture is drawn again when its inputs, its size or the color scheme
  change. To draw it again for another reason, change `version`.
- Until a picture is drawn, its box shows `placeholderColor`. While it
  is drawn again, its box shows the last picture.
- A picture that many boxes show is drawn once.

Drawn pictures are kept for reuse up to `PICTURE_MEMORY_BUDGET` (96 MB).
When the budget is full, the picture shown least recently is released
first. A picture that is on view is always kept.

## Without a picture worker

If the page starts no picture worker, the render worker can draw the
pictures itself, one picture per task, between its other tasks. Give it
the pictures, which load the first time a `Picture` is shown:

```ts
renderRoot(AppRoot).usePictures(() => import('./pictures').then(module => module.pictures));
```

If the render worker has neither a picture worker nor the pictures, each
`Picture` shows its placeholder, and the console tells you once.

## Limits

- **`keepPicture` and `rasterize` stay on the render worker.** They keep
  pixels of a subtree that is part of the live tree. A `Picture` is a
  separate tree, drawn from its inputs.
- **A picture is still.** It does not take input, and its own motion is
  not played.
- **The scale is the device's.** A picture on a board that is zoomed in
  is drawn at the device pixel ratio and scaled with the board.

## Next

[Frames and phases](/tooling/frames-and-phases) shows how to find what
holds up the render worker, and how to build a large subtree over
several tasks.
