import type { NodeId, UiNode } from './UiNode';

/**
 * Something under a node failed to build: a stream of children threw, or
 * a bound property's, or a modifier. What it did draw stays, and the rest
 * of the frame goes on; the console says it.
 */
export interface UiBuildFailure {
  /** The node whose part failed: the parent of a children stream, the node of a binding or a modifier. */
  readonly nodeId: NodeId;
  /** That node, while it is in the graph: a listener walks its parents to find whose tree the failure is in. */
  readonly node: UiNode | undefined;
  /** Which part of the node failed: `binding: text`, `modifier: drag, in attach` or `children`. */
  readonly part: string;
  /** What failed and where, as the console says it. */
  readonly message: string;
  readonly error: unknown;
  /**
   * The nodes whose children were being built as it failed, outermost
   * first. A node being built is linked to its parent only once what it
   * holds is built, so its parents may be found only here.
   */
  readonly building?: readonly UiNode[];
}

const listeners = new Set<(failure: UiBuildFailure) => void>();

/**
 * Hears every build failure on this thread. A tool that draws other
 * apps' trees inside its own (a design editor's frames) says in the frame
 * what failed in it, where before a part simply was not drawn and only
 * the console said why. Returns the way to stop.
 */
export function onBuildFailure(listener: (failure: UiBuildFailure) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Called where a build fails, after the console has been told: tells the
 * runtime whose graph it failed in (`own`, `UiGraph.buildFailureListener`),
 * then whatever hears the thread's. A listener that throws is left out,
 * not let through.
 */
export function reportBuildFailure(failure: UiBuildFailure, own?: ((failure: UiBuildFailure) => void) | null): void {
  for (const listener of own ? [own, ...listeners] : listeners) {
    try {
      listener(failure);
    } catch (error) {
      console.error('A build failure listener threw', error);
    }
  }
}
