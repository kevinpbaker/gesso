# How Gesso works

The [README](README.md) says what Gesso is for. This page says how it is built: the three threads, the one module they share, and the phases a frame runs through. The [documentation site](https://gesso-docs.vercel.app) goes deeper into each part.

## Three threads and a declared barrier

| Thread            | Owns                                                                                                                                                                          |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Shell** (main)  | the `<canvas>`, input forwarding, the editing proxy for IME, `ResizeObserver`, and the APIs that exist only here: history and the address bar, `localStorage`, clipboard, IPC |
| **App worker**    | api → storage → domain → view models. Plain RxJS                                                                                                                              |
| **Render worker** | components, the retained graph, layout, input dispatch, hit-testing, rasterization, and the runtime services                                                                  |

Application work has to cost something somewhere, and the arrangement decides what. State in the render worker costs dropped frames. State on the shell costs input latency. State in the app worker costs neither, which is what its thread buys.

A small app can keep its state in the render worker, as the one `pnpm create gesso-app` writes does. An application that does real work gives it a worker of its own: three files across three threads, joined by one shared module that holds names and shapes and no implementation.

```ts
// notes.contract.ts: the only module both workers import
import { defineChannel } from 'gesso-framework';

export interface NoteSummary {
  readonly id: string;
  readonly title: string;
}

/** The notes the person has written, and the one open in the editor. */
export const Notes = defineChannel('notes', {
  view: {
    /** Every note, newest first. */
    notes: [] as readonly NoteSummary[],
    /** The id of the note in the editor, or null when none is open. */
    openId: null as string | null
  },
  commands: {} as {
    /** Opens a note in the editor. @param id The note's id. */
    open(id: string): void;
    /** Starts a new, empty note and opens it. */
    create(): void;
  }
});
```

```ts
// notes.app.worker.ts: your application. Plain classes, plain RxJS.
import { BehaviorSubject } from 'rxjs';
import { serve, serveChannels } from 'gesso-framework/worker';
import { Notes, type NoteSummary } from './notes.contract';

class NotesDomain {
  readonly notes = new BehaviorSubject<readonly NoteSummary[]>([]);
  readonly openId = new BehaviorSubject<string | null>(null);

  open(id: string): void {
    this.openId.next(id);
  }

  create(): void {
    const note = { id: crypto.randomUUID(), title: 'Untitled' };
    this.notes.next([note, ...this.notes.value]);
    this.openId.next(note.id);
  }
}

const domain = new NotesDomain();

serveChannels([
  serve(Notes, {
    view: domain,
    commands: { open: id => domain.open(id), create: () => domain.create() }
  })
]);
```

```tsx
// notes.render.worker.tsx: everything the person sees
import { map } from 'rxjs/operators';
import { Button } from 'gesso-components';
import { renderRoot, type ComponentContext, type Inputs } from 'gesso-framework';
import { Notes, type NoteSummary } from './notes.contract';

function NoteItem(inputs: Inputs<{ note: NoteSummary }>) {
  return <text text={inputs.note.pipe(map(note => note.title))} />;
}

function NotesApp(_inputs: Inputs<{}>, ctx: ComponentContext) {
  const notes = ctx.channel(Notes);
  const items = notes.view.notes.pipe(map(list => list.map(note => <NoteItem key={note.id} note={note} />)));
  return (
    <column gap={12} padding={24}>
      {items}
      <Button label="New note" onClick={() => notes.send.create()} />
    </column>
  );
}

renderRoot(NotesApp).useChannel(Notes);
```

```ts
// main.ts: the main thread's entire job
import { createApp } from 'gesso-framework';

createApp({
  renderWorker: () => new Worker(new URL('./notes.render.worker.tsx', import.meta.url), { type: 'module' }),
  appLogicWorker: () => new Worker(new URL('./notes.app.worker.ts', import.meta.url), { type: 'module' })
}).mount('#app');
```

`gesso-vite-plugin` writes those two `new Worker` constructions when it finds the worker files under the names it looks for, such as `render.worker.tsx` and `app.worker.ts`, so with the plugin `main.ts` is `createApp().mount('#app')`.

Above `serveChannels` there is no framework import in the app worker's dependency graph. No decorator, no base class, no runtime, so every layer beneath it is testable with bare vitest, in node. `serve` checks the source against the token: an Observable for every view key, a handler for every command, each taking the arguments the token declares. The shell spawns both workers, creates one `MessageChannel` between them, hands each an end, and then holds neither. It cannot be in a patch's way even by accident.

Only plain data crosses. `provide()` checks each key's first emission in development and throws naming the path when it finds a `Date`, a `Map`, a `Set` or a class instance, because the structural differ would otherwise report "changed" forever. The barrier makes that a startup error rather than a silent performance bug.

Single-thread mode exists too, `createSyncApp(NotesApp).useChannel(Notes, { source }).mountSync('#app')`, for tests, headless rendering, and environments without `OffscreenCanvas`. Channels resolve in-process there, so the same contract runs with no ports. The full model is in [Channels and the barrier](apps/docs/structure/channels-and-the-barrier.md) and [Workers](apps/docs/guide/workers.md).

## The picture

```
┌──────────────────────────────────────────────────────────────────────────────┐
│  shell (main)     forwards input · owns the <canvas> · spawns both workers   │
└───────┬───────────────────────────────────────────────────┬──────────────────┘
        │ input, resize ↓        ↑ metrics, errors          │ platform events ↓
┌───────▼───────────────────────────────────────────┐  ┌────▼──────────────────┐
│  render worker                                    │  │  app worker           │
│                                                   │  │                       │
│   Components  ── body runs once ──┐               │  │   api                 │
│   Runtime services ── observables ┤               │  │    ↓                  │
│                                   ▼               │  │   storage (OPFS)      │
│   Retained UiGraph ◄── UiGraphBuilder reconciles  │  │    ↓                  │
│        │               keyed children, props,     │  │   domain              │
│        ▼               bindings, handlers         │  │    ↓                  │
│   LayoutEngine   measure → place → scroll,        │  │   view models         │
│        │         from relayout boundaries         │  │    ↓                  │
│        ▼                                          │  │   serveChannels       │
│   UiRenderer     Canvas2D │ WebGPU → Offscreen    │  │                       │
│   Input          hit-test · pointer · keyboard    │  │                       │
│                                                   │  │                       │
│   ctx.channel(token) ◄──────── patches ───────────┼──┼── MessageChannel      │
│           send.command() ─────────────────────────┼──┼─►  (never touches     │
│                                                   │  │     the main thread)  │
└───────────────────────────────────────────────────┘  └───────────────────────┘
```

## A frame

A frame runs as guarded, timed phases:

```
ticks → patches → environment → virtualize → layout → semantics → render
```

Animations advance, channel patches land, theme and environment values propagate, lazy windows advance, dirty subtrees re-lay out from their boundaries, the semantics tree is diffed, and the renderer paints. Each phase is timed and each is guarded, so a throw is reported to the shell instead of vanishing inside a worker. `FrameMetrics` come out the other side, including `inputLatencyMs` measured from the event's own `timeStamp` to the end of the frame that answers it. [Frames and phases](apps/docs/tooling/frames-and-phases.md) shows them in the profiler.

## The parts

| Area                         | The short version                                                                                                                                                                                                                                                                                                                                          | Read more                                                                                                                                                                                   |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Layout**                   | Flexbox in full: `stretch` by default, automatic minimum size, CSS §9.7 freeze-and-redistribute, wrap, reverse, RTL, `margin: auto`, `aspectRatio`. CSS Grid with typed tracks. `absolute`, `relative` and `sticky` positioning, and anchored overlays that flip to stay on screen. Lengths are tagged values, never strings: `columns: '1fr 1fr'` throws. | [Flex](apps/docs/layout/flex.md) · [Grid](apps/docs/layout/grid.md) · [Positioning](apps/docs/layout/positioning-and-overlays.md) · [Scrolling](apps/docs/layout/overflow-and-scrolling.md) |
| **Text**                     | One paragraph algorithm shared by the engine and both renderers. Word and character wrapping, `maxLines`, ellipsis, hanging spaces, fit-content width, real baselines.                                                                                                                                                                                     | [Text](apps/docs/guide/text.md) · [Rich text](apps/docs/guide/rich-text.md) · [Fonts](apps/docs/appearance/fonts.md)                                                                        |
| **Virtualization**           | `LazyColumn` mounts the visible rows plus an overscan band. Anchoring keeps the row under your eye still when estimates above it are corrected.                                                                                                                                                                                                            | [Virtualization](apps/docs/layout/virtualization.md)                                                                                                                                        |
| **Explainability**           | `engine.explain(node)` returns the constraints received, the sizes measured, and per-axis `decidedBy` in sentences. A change is laid out from the nearest relayout boundary, and the inspector shows which.                                                                                                                                                | [Asking the engine why](apps/docs/layout/explain.md) · [Inspecting a node](apps/docs/tooling/inspecting-a-node.md)                                                                          |
| **Typed authoring**          | Every factory is typed from the property registry, so a prop's type is the type layout and paint read. `Row({ y: 'middle' })` is a compile error. JSX is optional and compiles to the same calls.                                                                                                                                                          | [Your first component](apps/docs/guide/counter.md) · [Components run once](apps/docs/guide/components-run-once.md) · [Cells and bindings](apps/docs/guide/cells-and-bindings.md)            |
| **Components**               | Five tiers, one contract: controlled by default with an optional `defaultX`, themed through tokens with no colour props, keyboard operable from a keymap that is data, and emitting semantics.                                                                                                                                                             | [Components](apps/docs/components/index.md) · [Forms](apps/docs/guide/forms.md)                                                                                                             |
| **Semantics**                | Nodes carry `role`, `label`, `value` and `states`. The runtime diffs a semantics tree per frame and mirrors it to the platform's accessibility API. An unknown `role` fails the build.                                                                                                                                                                     | [Semantics](apps/docs/access/semantics.md) · [The mirror](apps/docs/access/the-mirror.md) · [Keyboard](apps/docs/access/keyboard.md)                                                        |
| **Testing**                  | `gesso-testing` mounts a tree on a manual clock over a canvas double and queries it through the semantics tree. A `toHaveBox` that misses prints `explain`'s answer under it.                                                                                                                                                                              | [Testing](apps/docs/guide/testing.md)                                                                                                                                                       |
| **Routing**                  | Routes declare full paths and a `parent`, so params are typed from the path. Guards run outermost first; the only thing on the wire is a url.                                                                                                                                                                                                              | [Routing](apps/docs/structure/routing.md)                                                                                                                                                   |
| **Modifiers**                | Extend what an element does (hover, press, focus rings, tooltips, drag, measurement) without wrapping it in a component, like Compose's `Modifier.Node` or Svelte's `use:action`.                                                                                                                                                                          | [Modifiers](apps/docs/interaction/modifiers.md) · [Writing a modifier](apps/docs/interaction/writing-a-modifier.md)                                                                         |
| **Animation & transitions**  | `animate` and `spring` on cells, declarative `transition`, FLIP on reorder, enter and exit, and shared elements across routes. Reduced motion arrives from the shell.                                                                                                                                                                                      | [Motion](apps/docs/appearance/motion.md) · [Enter and exit](apps/docs/appearance/enter-and-exit.md) · [Shared elements](apps/docs/appearance/shared-elements.md)                            |
| **Editing, selection, find** | `EditableText` has a caret, selection, undo, IME composition and clipboard, with the buffer owned by the render worker. Find is a controller over the retained graph.                                                                                                                                                                                      | [Text editing and IME](apps/docs/interaction/text-editing-and-ime.md) · [Selection](apps/docs/interaction/selection.md) · [Find](apps/docs/interaction/find.md)                             |
| **Input**                    | Pointer, wheel, keyboard, focus, gestures and hit-testing run in the render worker against the painted boxes. Event props are reconciled with the node, so a handler never outlives its element.                                                                                                                                                           | [Pointer and keyboard](apps/docs/interaction/pointer-and-keyboard.md) · [Gestures](apps/docs/interaction/touch-and-gestures.md) · [Drag and drop](apps/docs/interaction/drag-and-drop.md)   |
| **Two renderers**            | `Canvas2DRenderer` and `WebGPURenderer` implement one `UiRenderer` interface. The WebGPU backend builds one ordered command list in Canvas2D's exact sequence. Nothing above the renderer knows which one it got.                                                                                                                                          | [Canvas2D and WebGPU](apps/docs/rendering/canvas2d-and-webgpu.md)                                                                                                                           |
| **Themes**                   | `UiEnvironment` carries typed, scoped, reactive values down the tree, and a theme change dirties exactly the nodes that read it.                                                                                                                                                                                                                           | [Themes and the environment](apps/docs/appearance/themes-and-the-environment.md) · [Light and dark](apps/docs/guide/appearance.md)                                                          |
| **Devtools**                 | A canvas app that throws leaves its last good frame on screen. `gesso-devtools` draws the error over the app with source-mapped stacks, and a Chrome devtools panel shows the tree, a node's report, the workers' consoles, the frame profiler and the action log.                                                                                         | [Devtools](apps/docs/tooling/devtools.md) · [Errors and the overlay](apps/docs/structure/errors-and-the-overlay.md) · [Frames and phases](apps/docs/tooling/frames-and-phases.md)           |
| **Desktop**                  | `gesso-electrobun` runs an application in a native window with its stores in the main process, so every window shows the same state.                                                                                                                                                                                                                       | [Gesso on Electrobun](apps/docs/structure/gesso-on-electrobun.md) · [Desktop windows](apps/docs/structure/desktop-windows.md)                                                               |
