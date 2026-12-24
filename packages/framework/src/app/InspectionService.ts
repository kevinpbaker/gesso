import { Observable, Subject } from 'rxjs';
import type { LayoutExplanation, MotionLiftRefusal, SlowTask, UiKeptPicture, UiNode } from 'gesso-core';

import type { UiNodeReport } from './NodeReport';

/**
 * What is on the screen, as a component can ask: the nodes under a
 * point, and what each one is.
 *
 * The inspector already answers both, for the devtools panel, from the
 * runtime's hit tester and its node report. A tool built in Gesso that
 * points at Gesso needs the same answers from inside the tree: a design
 * editor whose canvas holds live frames, where a click picks the box
 * under it instead of pressing it and says which line wrote it. So the
 * runtime puts them here, as it puts frames in `FrameService`.
 * Injected like any service: `ctx.inject(InspectionService)`.
 */
export class InspectionService {
  private host: InspectionHost | null = null;
  private readonly slow = new Subject<SlowTask>();

  /**
   * Each render-worker task that took longer than the slow-task
   * threshold, with what it spent its time on: the components that
   * built or reconciled, the frame's phases, fonts and pictures, the
   * most first. Watched in development only (`watchSlowTasks`); in a
   * production build this never emits. The console says each one too.
   */
  readonly slowTasks: Observable<SlowTask> = this.slow.asObservable();

  /** Called by the runtime; not for components. */
  publishSlowTask(task: SlowTask): void {
    this.slow.next(task);
  }

  /** Called by the runtime; not for components. */
  attach(host: InspectionHost): void {
    this.host = host;
  }

  /**
   * Every node under a point, topmost first, in the coordinates a
   * pointer event carries: the one a press would reach, then each one
   * it is painted over. Empty before the first frame.
   *
   * With `drawn`, a disabled control and what it holds are listed too,
   * though a press passes over them: what a design tool picks from,
   * where a disabled button is a layer like any other.
   *
   * With `within`, only that node and what it holds, and nothing else
   * is looked at: for a tool that picks inside one frame of a board of
   * hundreds, which is otherwise every frame walked on each pointer move.
   */
  nodesAt(x: number, y: number, options?: { readonly drawn?: boolean; readonly within?: UiNode }): readonly UiNode[] {
    return this.host?.nodesAt(x, y, options) ?? [];
  }

  /**
   * What the node is, as the inspector reports it: its box, its props,
   * the components that rendered it and, compiled for development, the
   * line that wrote it (`source`) and where each of those components
   * was used (`owners[].usedAt`).
   */
  inspect(node: UiNode): UiNodeReport {
    if (this.host === null) {
      throw new Error('InspectionService has nothing to inspect before the runtime has built its tree.');
    }
    return this.host.inspect(node);
  }

  /**
   * Why the node has the size it has, as the layout decided it: for
   * each axis, the rule that fixed it (`decidedBy`: its own length, a
   * flex share, a stretch across its parent, its content, a clamp) and
   * the sentences that say so. What a design tool needs to tell an
   * element that fills its parent from one that only happens to be as
   * wide, which the box alone cannot. Null before the node is laid out.
   */
  explain(node: UiNode): LayoutExplanation | null {
    return this.host?.explain?.(node) ?? null;
  }

  /**
   * Where the node is drawn, as `inspect(node).box` reports it, without
   * the rest of the report: for an editor that reads the boxes of many
   * nodes as its view moves (a minimap of a board of frames), where
   * building each node's props, owners and source was most of the cost.
   */
  box(node: UiNode): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } {
    if (this.host === null) {
      throw new Error('InspectionService has nothing to measure before the runtime has built its tree.');
    }
    return this.host.box?.(node) ?? this.host.inspect(node).box;
  }

  /**
   * Where a text node's lines are drawn, each in the node's own box (its
   * top left is 0, 0), as the renderer lays them out: the words, and the
   * width they take. A text stretched across its row, or given a width, is
   * wider than its words; what compares it with a web page, where a text
   * is where its words are, needs where they are. Empty for a node with no
   * text, or before it is laid out.
   */
  textLines(node: UiNode): readonly UiTextLine[] {
    if (this.host === null) {
      throw new Error('InspectionService has nothing to measure before the runtime has built its tree.');
    }
    return this.host.textLines?.(node) ?? [];
  }

  /**
   * Where the node is seen on the screen: `box` with every transform
   * above it applied, so a node in a frame drawn at half its size is
   * half its size, where it is drawn. What an overlay laid over the
   * live tree is placed by (an outline on the component under the
   * pointer). `box` keeps the untransformed box, which is where the
   * node is in the layout: what an editor reading a zoomed board in
   * the board's own coordinates (a minimap) needs.
   */
  screenBox(node: UiNode): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } {
    if (this.host === null) {
      throw new Error('InspectionService has nothing to measure before the runtime has built its tree.');
    }
    return this.host.screenBox?.(node) ?? this.box(node);
  }

  /**
   * Draws a node as though it declared `value` for `property`, until
   * the preview is ended or the node leaves the tree.
   *
   * What a design editor shows while a value is being chosen: a padding
   * dragged or a colour hovered in a list is drawn at once, on the
   * live tree, and only written to the source when the designer lets go.
   * It wins over the element's own value and over its modifiers, and
   * ending it restores whichever of those was there, inheritance
   * included. The name and value are a prop's, as JSX would write them.
   */
  preview(node: UiNode, property: string, value: unknown): void {
    this.host?.preview?.(node, property, value);
  }

  /** Ends a preview of one property, or of every property previewed on the node. */
  endPreview(node: UiNode, property?: string): void {
    this.host?.endPreview?.(node, property);
  }

  /**
   * What a component's parent supplied for each input, as given: a data
   * object, an element with the line that wrote it, a handler or a
   * stream. The component is named by its anchor, as
   * `inspect(node).owners[].anchorId` gives it. Empty for an anchor no
   * component holds.
   *
   * An owner report says only what plain words can (`UiOwnerReport.inputs`)
   * and may be sent to another thread. This is the values themselves, for
   * a tool beside the tree: what a design editor writes a list's data
   * and a component's slots from. Read only.
   */
  suppliedInputs(anchorId: string): ReadonlyMap<string, unknown> {
    return this.host?.suppliedInputs?.(anchorId) ?? new Map();
  }

  /**
   * Draws a component as though its parent passed `inputs`, over what
   * the parent did pass, until the preview is ended or the component
   * leaves the tree. The component is named by its anchor, as
   * `inspect(node).owners[].anchorId` gives it.
   *
   * What a design editor shows when a component on a played screen is
   * jumped to one of its states (Filled, Error, Disabled): the same
   * instance, still live, given that state's inputs, and the inputs it
   * was written with back when the preview ends. A later preview of the
   * same component replaces this one. The names and values are props',
   * as JSX would write them. An anchor no component holds is ignored.
   */
  previewInputs(anchorId: string, inputs: Readonly<Record<string, unknown>>): void {
    this.host?.previewInputs?.(anchorId, inputs);
  }

  /** Ends a preview of a component's inputs: its parent's are its own again. */
  endInputPreview(anchorId: string): void {
    this.host?.previewInputs?.(anchorId, null);
  }

  /**
   * Starts a live component again from `inputs`, as `StartingInputs`
   * starts one when it is made: each is its parent's again once the
   * parent passes something new for it, unlike a preview, which holds
   * it. A later call replaces this one, and the inputs it no longer
   * names are the parent's again; null hands every one back.
   *
   * What a design editor's player does when a flow's next step is the
   * same screen with other inputs: the screen stays, so a sheet the step
   * closes plays its exit and a tour glides to the step's stop. An
   * anchor no component holds is ignored.
   */
  startInputs(anchorId: string, inputs: Readonly<Record<string, unknown>> | null): void {
    this.host?.startInputs?.(anchorId, inputs);
  }

  /**
   * Presses a node, or replaces the text of the field it is, as a
   * person would: a click at the middle of where it is drawn, which
   * its handlers and every handler above it get, or the edit a
   * keyboard makes once it has focus. The path the accessibility
   * mirror's actions take, for any node in the tree, record or not.
   *
   * What a design editor's agent does to play a prototype in its live
   * frames: a row pressed, an email typed, by a node it found with
   * `nodesAt` or by walking the tree. False when it did not take: a
   * node no longer in the tree, or a field that could not have focus
   * because an open dialog's trap holds it, or takes no text.
   */
  act(node: UiNode, action: 'click' | 'setValue', value?: string): boolean {
    if (this.host?.act === undefined) {
      throw new Error('InspectionService cannot act before the runtime has built its tree.');
    }
    return this.host.act(node, action, value);
  }

  /**
   * A pointer's press, move or release at a point in the window, as the
   * shell's pointer events arrive: through the same controller, so a
   * press that moves past the slop is a pan, a slider's thumb follows
   * it, and a release ends it. In window pixels, where `screenBox` and
   * `nodesAt` are. A move reports the button held from the last press
   * until its release.
   *
   * What a design editor's agent drags with, where `act` only clicks: a
   * range slider's thumb, a card in a carousel, a sheet's handle. False
   * before the runtime has built its tree.
   */
  pointer(phase: 'down' | 'move' | 'up', x: number, y: number): boolean {
    if (this.host?.pointer === undefined) {
      return false;
    }
    this.host.pointer(phase, x, y);
    return true;
  }

  /**
   * The node as the window last drew it, as a PNG: its box as drawn,
   * through its own transform and those above it, cut to the window, at `scale` (default 1, at most
   * the screen's density). The pixels of the last frame, so a caller that
   * changed what is drawn has a frame drawn first.
   *
   * What a design editor's agent takes a picture of a live frame by, at
   * moments it chose: a prototype's motion seeked to 0, 120 and 240 ms on
   * a held clock. Only a Canvas2D window is read back; on WebGPU, or with
   * nothing to read, it answers why not, as text.
   */
  /**
   * A copy of the pixels the renderer keeps of a `rasterize` node, when
   * they show it as it is now, placed in the node's layout coordinates:
   * the caller's bitmap, which outlives the node. At once, unlike
   * `capture`, so it can be taken as the node is about to go, for what
   * replaces it to show until it has drawn. Null when none current are
   * kept, or the renderer keeps none (WebGPU).
   */
  picture(node: UiNode): UiKeptPicture | null {
    return this.host?.picture?.(node) ?? null;
  }

  /**
   * How many times since the last call a moving node the page would have
   * played (\`setMotionLift\`) was drawn by the render worker instead, by
   * why, and the count started again. Empty when none was, or on WebGPU.
   *
   * A moving node drawn by the worker stops when the worker is busy, so
   * a transition that should play on the page and does not is what this
   * finds: a screen pushed inside a \`rasterize\` node reads
   * \`{ rasterized: n }\`.
   */
  takeLiftRefusals(): Readonly<Partial<Record<MotionLiftRefusal, number>>> {
    return this.host?.takeLiftRefusals?.() ?? {};
  }

  capture(node: UiNode, scale = 1): Promise<UiNodeCapture | string> {
    if (this.host?.capture === undefined) {
      return Promise.resolve('Nothing can be captured before the runtime has built its tree.');
    }
    return this.host.capture(node, scale);
  }
}

/** What the runtime gives the service. */
export interface InspectionHost {
  nodesAt(x: number, y: number, options?: { readonly drawn?: boolean; readonly within?: UiNode }): readonly UiNode[];
  inspect(node: UiNode): UiNodeReport;
  /** Why the node has its size, as the layout engine explains it. */
  explain?(node: UiNode): LayoutExplanation | null;
  /** The node's box alone, as `inspect` reports it. */
  box?(node: UiNode): { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  /** Where a text node's lines are drawn, in its own box. */
  textLines?(node: UiNode): readonly UiTextLine[];
  /** The node's box with the transforms above it applied. */
  screenBox?(node: UiNode): { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  preview?(node: UiNode, property: string, value: unknown): void;
  endPreview?(node: UiNode, property?: string): void;
  suppliedInputs?(anchorId: string): ReadonlyMap<string, unknown> | undefined;
  /** Null ends the preview. */
  previewInputs?(anchorId: string, inputs: Readonly<Record<string, unknown>> | null): void;
  /** Null hands every started input back to the parent. */
  startInputs?(anchorId: string, inputs: Readonly<Record<string, unknown>> | null): void;
  /** A pointer event at a point in the window, as the shell sends one. */
  pointer?(phase: 'down' | 'move' | 'up', x: number, y: number): void;
  act?(node: UiNode, action: 'click' | 'setValue', value?: string): boolean;
  capture?(node: UiNode, scale: number): Promise<UiNodeCapture | string>;
  picture?(node: UiNode): UiKeptPicture | null;
  takeLiftRefusals?(): Readonly<Partial<Record<MotionLiftRefusal, number>>>;
}

/** One line of a text node as drawn: its words, and where, in the node's own box. */
export interface UiTextLine {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A node as last drawn, as a PNG, and where in the window, in logical pixels. */
export interface UiNodeCapture {
  readonly png: Uint8Array;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
}
