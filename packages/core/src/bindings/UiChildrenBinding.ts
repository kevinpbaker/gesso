import type { Observable, Subscription } from 'rxjs';

import { reportBuildFailure } from '../graph/BuildFailures';
import { DirtyFlags } from '../graph/DirtyFlags';
import type { NodeId } from '../graph/UiNode';
import type { UiGraph } from '../graph/UiGraph';
import type { UiGraphBuilder } from '../composition/UiGraphBuilder';
import type { UiChild } from '../composition/UiElement';

export type ChildrenBindingId = number;

/**
 * Binds an observable stream of child definitions to a fragment anchor.
 *
 * When the observable emits, the emitted UiElement(s) are reconciled
 * into the fragment's children. The fragment itself is invisible to
 * layout, rendering, and hit-testing; it exists only as a stable anchor
 * in the retained graph.
 */
export class UiChildrenBinding {
  private subscription: Subscription | null = null;

  /** Its fragment was removed: a list it is sent until it is disconnected (`UiTeardown`) is dropped. */
  private retired = false;

  /** Whether its stream has sent a list yet, or ended. */
  private answered = false;

  constructor(
    public readonly id: ChildrenBindingId,
    public readonly parentId: NodeId,
    public readonly fragmentId: NodeId,
    public readonly observable: Observable<UiChild | readonly UiChild[]>,
    private readonly graph: UiGraph,
    private readonly builder: UiGraphBuilder
  ) {}

  /**
   * Start listening to the observable.
   */
  connect(): void {
    if (this.subscription !== null) {
      throw new Error(`Children binding ${this.id} is already connected.`);
    }
    this.subscription = this.observable.subscribe({
      next: value => {
        this.answered = true;
        // A throw here went to RxJS as an unhandled error: the children were not drawn while the rest of the
        // screen was, and nothing on it said why. Said as a stream's error is, and the next value built.
        try {
          this.handleValue(value);
        } catch (error) {
          this.report(error);
        }
      },
      error: error => {
        this.answered = true;
        this.report(error);
        this.disconnect();
      },
      complete: () => {
        this.answered = true;
      }
    });
  }

  /**
   * Whether it is connected and its stream has sent nothing yet: a
   * component whose Observable waits on a fetch before its first view.
   * Its fragment is empty until then, and a tree drawn once
   * (`renderFrame`) would draw it empty.
   */
  get awaitingFirstValue(): boolean {
    return this.subscription !== null && !this.answered && !this.retired;
  }

  /**
   * Stop listening and detach the subscription.
   */
  disconnect(): void {
    this.subscription?.unsubscribe();
    this.subscription = null;
  }

  /**
   * Stops it building under its fragment, which was removed; it is
   * disconnected later, a slice at a time. Its fragment's id may already
   * be another node's.
   */
  retire(): void {
    this.retired = true;
  }

  /** Said in the console, and to whatever hears build failures (`onBuildFailure`): a design editor's frame says it. */
  private report(error: unknown): void {
    const message = this.failure(error);
    console.error(message, error);
    const node = this.graph.getNode(this.parentId);
    reportBuildFailure(
      { nodeId: this.parentId, node, part: 'children', message, error },
      this.graph.buildFailureListener
    );
  }

  /**
   * What went wrong first, then where it is written, then the node ids.
   * The ids are paths from the root and run long in a deep tree; a log
   * line cut to its first few hundred characters must still say what
   * failed and where.
   */
  private failure(error: unknown): string {
    const said =
      error instanceof Error ? `${error.name}: ${error.message}` : typeof error === 'string' ? error : String(error);
    const parent = this.graph.getNode(this.parentId);
    const source = parent === undefined ? undefined : this.builder.sourceOf(parent);
    const where =
      source === undefined
        ? ''
        : ` The element is written at ${source.fileName}:${source.lineNumber}:${source.columnNumber}.`;
    return `Children binding ${this.id} failed: ${said}.${where} (${this.parentId} → ${this.fragmentId})`;
  }

  private handleValue(value: UiChild | readonly UiChild[]): void {
    if (this.retired) {
      return;
    }
    const definitions = Array.isArray(value) ? (value as readonly UiChild[]) : [value as UiChild];
    const fragment = this.graph.requireNode(this.fragmentId);
    // The same list again (an empty one, or one keyed as before) leaves
    // the parent's layout alone: a stream that follows a value moving
    // every frame, the zoom of a board, would otherwise lay out every
    // parent it is bound under on each one. What changed in a kept
    // child marks that child itself.
    if (this.builder.reconcileChildren(fragment, definitions).changed) {
      this.graph.markDirty(this.graph.requireNode(this.parentId), DirtyFlags.Children);
    }
  }
}
