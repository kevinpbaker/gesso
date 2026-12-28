---
description: The seven phases of a Gesso frame, reading the frame profiler, and turning a frame cost into a test that fails.
---

# Frames and phases

A Gesso frame runs seven phases in a fixed order, and each frame reports
what each phase cost. This page tells you how to read those numbers,
in the profiler strip and in `FrameMetrics`, and how to turn a cost you
care about into a test.

| Phase         | What runs                                                            |
| ------------- | -------------------------------------------------------------------- |
| `ticks`       | Running animations advance                                           |
| `patches`     | Channel replicas apply what arrived from a data worker               |
| `environment` | Scoped values that changed reach the nodes below them                |
| `virtualize`  | Lazy lists decide which rows are mounted                             |
| `layout`      | Measure and place, from the nodes that changed                       |
| `semantics`   | The semantics tree is rebuilt and diffed, when a mirror is listening |
| `render`      | The scene is drawn                                                   |

The first four run before the frame collects what changed. The last
three run against that set.

**A phase that reads zero had no work.** The numbers are not smoothed,
so an idle app reports `ticks 0`, and an app that does not has an
animation running.

## No change, no frame

A frame runs only when something changed. An app that is waiting for
the person draws nothing and costs nothing, so the frame rate of a quiet
app is zero, not 60. When a frame does run, only the changed nodes are
measured again. This review queue has forty rows, and checking one
changes one row:

<<< @/src/examples/FrameBudgetExample.tsx#list

## The profiler

`mountFrameProfiler(host)` draws the last 180 frames, about three
seconds, as a strip of stacked bars. It is the Frames tab of
[the devtools panel](/tooling/the-devtools-panel), and it mounts by
itself over the canvas too. Feed it each frame's metrics; see
[devtools](/tooling/devtools) for the setup.

```ts
const profiler = mountFrameProfiler(host);
const app = createApp({
  renderWorker: () => new Worker(new URL('./app.worker.ts', import.meta.url), { type: 'module' }),
  onFrame: metrics => profiler.report(metrics)
});
profiler.setVisible(true);
```

A strip shows three things that an average hides:

- **A stall.** One 40 ms frame in a hundred is lost in a mean and is a
  spike in the strip.
- **A phase that wakes only sometimes.** `patches` and `environment`
  run on few frames, so an average calls them idle on the frames where
  they were the whole cost. The legend keeps each phase's worst value
  over the window and leaves out a phase that never ran.
- **A change.** A render that grew when a route changed is a step in
  the strip.

The line across the strip is the 60 Hz budget, 16.7 ms. The scale
follows the worst frame in view, so the height of that line is part of
the reading: low on the strip means frames well over budget.

## The numbers beside it

| Readout   | What it is                                                                                                          |
| --------- | ------------------------------------------------------------------------------------------------------------------- |
| `fps`     | From the gaps between the frames' own timestamps, not a clock on the main thread                                    |
| `display` | How often the page can show a frame: what `fps` is out of. A desktop window held at 60 on a 120 Hz display reads 60 |
| `frame`   | The mean frame duration in the window                                                                               |
| `worst`   | The longest frame                                                                                                   |
| `gap`     | The longest gap between two frames: the measure of a stall                                                          |
| `input`   | The longest wait from the shell receiving an event to the frame that answered it                                    |
| `peak`    | The top of the strip's scale                                                                                        |

Read `gap` and `input` together. They tell the threads apart: a blocked
main thread delays input, which comes through the shell, while the
render worker keeps an even `gap`.

The same values are on each `FrameMetrics`: `durationMs`, `phases`,
`measured` (nodes the layout phase measured), `layoutPasses`, `at` (when
the frame finished, on the render thread's clock) and `inputLatencyMs`.
In a worker app, a component can read them through `FrameService`, as
[the renderer page](/rendering/canvas2d-and-webgpu) does.

## The semantics phase

`semantics` costs nothing while no mirror listens. A changed label
marks the tree stale, and the tree is built when something asks for it.
With the mirror on, a frame that only moved boxes sends positions and
does not rebuild the tree. If `semantics` is large on frames where
nothing was renamed, look for a bound label that changes every frame.

## Slow tasks

Everything on the render worker waits for the task in front of it:
hover, a press, typing, layout, new content. In development, Gesso
warns about any render-worker task that takes longer than 50 ms, and
names what took the time:

```
Gesso: a render-worker task (message pointer) took 212 ms, over 50 ms. …
  180 ms  <FlowStepPicture> built or reconciled ×12 (src/Board.tsx:48:9)
  20 ms  layout phase
  9 ms  picture of FlowStep
```

A task is a frame or one message from the page, such as a press or a
resize. Each line is a cause, the most first, with the time spent in it
alone: a component that built or reconciled what it renders, a frame
phase, a font face being parsed, or a picture (a `rasterize` or
`keepPicture` subtree) being drawn. A component's time does not include
the components inside it, and a phase's time does not include the
components it built. A last line names the task itself when code outside
all of these took the time, such as a handler or a subscription.

The warning goes to the console of the render worker, at most once in
two seconds, and to the inspector: the devtools panel shows it in its
console, and `InspectionService.slowTasks` emits each one, for a tool
that shows them itself.

**Development only.** The JSX development runtime turns the warnings
on, and a dev server compiles your `.tsx` files against it. A production
build does not, and it does not carry the code that times tasks: each
frame and each component reads one empty field and goes on. To watch in
another build, call `watchSlowTasks(true)`, or give a threshold,
`watchSlowTasks({ thresholdMs: 100 })`. To watch nothing in development,
set `globalThis.__GESSO_SLOW_TASKS__ = false` before your first element
is made.

## Big builds, over several tasks

A component's body runs when it mounts, so a large subtree is built in
one task: a screen of a hundred components, or a page of list rows that
each draw a chart. Inside a `staged` node, Gesso spreads that work over
several tasks:

```tsx
<column staged>
  <Report />
</column>
```

- A task builds for 8 ms (`STAGED_BUILD_MS`). A component that mounts
  in a staged node after that waits for a later task.
- The waiting components are built in slices of 8 ms. Input and frames
  run between the slices.
- The staged node is not drawn while anything in it waits. It is not hit
  by a pointer, it cannot have focus, and the semantics tree does not
  show it. You see it when it is whole, never half built.
- Once a staged node is shown whole, a later update in it is built at
  once, so an update does not hide a screen that is on view.

Every lazy list item and every `EmbeddedScreen` is staged. A subtree
that builds in less than 8 ms is built in one task, as before.
`renderFrame` waits for the waiting components (`stagedBuildsPending`).
Specs turn staging off (`globalThis.__GESSO_STAGED_BUILDS__ = false`),
so that a slow machine cannot split a build that a spec asserts on.

## Budgets, rather than watching

A number in a strip needs someone to look at it. A number in a spec
fails the build. `renderTest` records every frame's metrics in
`ui.frames`, so a test can hold the review queue to its cost:

<<< @/src/examples/FrameBudgetExample.spec.ts#budget

The first test checks one row and asserts that the frames it caused
measured fewer than 20 nodes and applied no patches. The second asserts
that a frame with nothing to do is not drawn.

## Limits

- **No GPU stage split in the strip.** `FrameMetrics.gpu` splits the
  WebGPU render phase into its stages; the strip shows `render` as one
  band.
- **No stack sampling.** It tells you which phase, and a slow task
  which component, not which function. Use the browser's profiler for
  that: a render worker is a thread of
  its own there, and the panel's **Marks** toggle names each phase in
  the recording.
- **No history beyond the window.** Nothing is saved, and you cannot
  freeze the strip to read one frame.

## Next

[The action log](/tooling/the-action-log): what crossed each channel,
and what the screen showed at each step.
