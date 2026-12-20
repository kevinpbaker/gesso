import type { UiNode } from '../graph/UiNode';
import type { UiSourceLocation } from '../composition/UiElement';
import type { SlowTask, SlowTaskCauseKind } from './SlowTasks';

/**
 * What the engine tells a slow-task watcher (`watchSlowTasks`): where
 * its tasks and their spans begin and end. Pair each begin with its end,
 * in a `finally`.
 */
export interface SlowTaskWatch {
  /** A task: a frame, a message from the page. One begun inside another is part of it. */
  beginTask(label: string): void;
  endTask(): void;
  /** A span inside the task: a component built, a phase, a font face, a picture. Spans nest. */
  beginSpan(kind: SlowTaskCauseKind, name: string, source?: UiSourceLocation): void;
  endSpan(): void;
}

/**
 * The slow-task watcher, if one watches, and who hears what it finds.
 *
 * Only this is in every build: each place a task or span begins reads
 * `watch` and does nothing more while it is null, as it is in a
 * production build. The watcher itself is in `SlowTasks`, which only
 * the JSX development runtime and `watchSlowTasks` load, so a production
 * build does not carry it.
 */
export const slowTaskWatching: {
  watch: SlowTaskWatch | null;
  /** Each slow task, as the watcher reports it; the runtime passes them to the inspector. */
  readonly listeners: Set<(task: SlowTask) => void>;
  /** How a report names a node, as what drew a picture: the runtime gives the component that rendered it. */
  namer: ((node: UiNode) => string | undefined) | null;
} = { watch: null, listeners: new Set(), namer: null };

/** A node's name in a report: its component's, or its id. */
export function slowTaskNodeName(node: UiNode): string {
  return slowTaskWatching.namer?.(node) ?? node.id;
}
