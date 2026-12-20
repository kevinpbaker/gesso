import type { UiSourceLocation } from '../composition/UiElement';
import { slowTaskWatching, type SlowTaskWatch } from './SlowTaskWatch';

/**
 * Render-worker tasks that ran long, and what in them did.
 *
 * Everything an application does on the render worker holds back what
 * only the worker can do: hover, a press, typing, layout, new content.
 * A component that builds a picture in 300 ms, or a startup that parses
 * seven hundred font faces, is a frame the person waits through, and
 * the browser's own profiler shows one long task with nothing inside it
 * to say whose. This names it: a task past the threshold is reported
 * with its causes, the components that built or reconciled in it, the
 * frame phases, the fonts and the pictures, each with the time spent in
 * it alone (its own, without what ran inside it).
 *
 * **Development only, unless asked.** The JSX development runtime
 * (`jsxDEV`), which a dev server compiles a `.tsx` file against and a
 * production build never does, loads this module and turns it on. A
 * production build does not carry it: the engine reads one field per
 * task and span (`slowTaskWatching`) and finds nothing there. Calling
 * `watchSlowTasks` turns it on or off in any build, and
 * `globalThis.__GESSO_SLOW_TASKS__ = false`, set before the first
 * element is made, keeps development from turning it on.
 */

/** What a span timed. */
export type SlowTaskCauseKind = 'component' | 'phase' | 'font' | 'picture' | 'task';

/** One thing a slow task spent its time on, added up over the task. */
export interface SlowTaskCause {
  readonly kind: SlowTaskCauseKind;
  /** The component's name, the phase, the font family, or what drew the picture. */
  readonly name: string;
  /** Milliseconds spent in it alone, without the spans that ran inside it. */
  readonly selfMs: number;
  /** How many times it ran in the task. */
  readonly count: number;
  /** Where the component was used, compiled for development: `file:line:column`. */
  readonly source?: string;
}

/** A render-worker task that took longer than the threshold. */
export interface SlowTask {
  /** What the task was: `frame`, `message <type>`, `fonts`. */
  readonly label: string;
  readonly durationMs: number;
  /** When it started, on this thread's `performance.now()` clock. */
  readonly startedAt: number;
  /** The threshold it went over. */
  readonly thresholdMs: number;
  /** What it spent its time on, the most first; a `task` cause is the time no span covered. */
  readonly causes: readonly SlowTaskCause[];
}

/** Past this, a task is slow: three frames at 60 Hz, the point at which a press feels late. */
export const SLOW_TASK_MS = 50;

/** Causes shorter than this are left out of a report; they are not what to look at. */
const MIN_CAUSE_MS = 1;

/** The console says one slow task at most this often; the rest are counted in the next line it says. */
const CONSOLE_EVERY_MS = 2000;

/** A span open now. */
interface OpenSpan {
  readonly key: string;
  readonly started: number;
  /** Time spent in spans inside it, so its own is what is left. */
  inner: number;
}

interface Totals {
  readonly kind: SlowTaskCauseKind;
  readonly name: string;
  readonly source: string | undefined;
  selfMs: number;
  count: number;
}

class SlowTaskWatcher implements SlowTaskWatch {
  thresholdMs = SLOW_TASK_MS;
  quiet = false;
  private depth = 0;
  private label = '';
  private started = 0;
  /** Time spent in the task's outermost spans, so the rest is the task's own. */
  private covered = 0;
  private readonly open: OpenSpan[] = [];
  private readonly totals = new Map<string, Totals>();
  private lastSaid = -Infinity;
  private unsaid = 0;

  beginTask(label: string): void {
    if (this.depth++ === 0) {
      this.label = label;
      this.started = performance.now();
      this.covered = 0;
      this.totals.clear();
      this.open.length = 0;
    }
  }

  endTask(): void {
    if (this.depth === 0 || --this.depth > 0) {
      return;
    }
    const duration = performance.now() - this.started;
    if (duration >= this.thresholdMs) {
      this.report(duration);
    }
    this.totals.clear();
    this.open.length = 0;
  }

  beginSpan(kind: SlowTaskCauseKind, name: string, source?: UiSourceLocation): void {
    if (this.depth === 0) {
      return;
    }
    const key = `${kind}\u0000${name}`;
    if (!this.totals.has(key)) {
      this.totals.set(key, {
        kind,
        name,
        source: source === undefined ? undefined : `${source.fileName}:${source.lineNumber}:${source.columnNumber}`,
        selfMs: 0,
        count: 0
      });
    }
    this.open.push({ key, started: performance.now(), inner: 0 });
  }

  endSpan(): void {
    const span = this.depth === 0 ? undefined : this.open.pop();
    if (span === undefined) {
      return;
    }
    const elapsed = performance.now() - span.started;
    const parent = this.open.at(-1);
    if (parent === undefined) {
      this.covered += elapsed;
    } else {
      parent.inner += elapsed;
    }
    const total = this.totals.get(span.key)!;
    total.selfMs += elapsed - span.inner;
    total.count++;
  }

  /** Drops a task a throw left open, as turning the reports off does. */
  reset(): void {
    this.depth = 0;
    this.open.length = 0;
    this.totals.clear();
  }

  private report(duration: number): void {
    const causes: SlowTaskCause[] = [];
    for (const { kind, name, source, selfMs, count } of this.totals.values()) {
      if (selfMs >= MIN_CAUSE_MS) {
        causes.push({ kind, name, selfMs, count, ...(source === undefined ? {} : { source }) });
      }
    }
    const own = duration - this.covered;
    if (own >= MIN_CAUSE_MS) {
      causes.push({ kind: 'task', name: this.label, selfMs: own, count: 1 });
    }
    causes.sort((a, b) => b.selfMs - a.selfMs);
    const task: SlowTask = {
      label: this.label,
      durationMs: duration,
      startedAt: this.started,
      thresholdMs: this.thresholdMs,
      causes
    };
    for (const listener of slowTaskWatching.listeners) {
      try {
        listener(task);
      } catch {
        // A listener's failure is not the task's.
      }
    }
    if (!this.quiet) {
      this.say(task);
    }
  }

  /** Says a slow task in the console, unless one was said in the last `CONSOLE_EVERY_MS`. */
  private say(task: SlowTask): void {
    const at = task.startedAt + task.durationMs;
    if (at - this.lastSaid < CONSOLE_EVERY_MS) {
      this.unsaid++;
      return;
    }
    this.lastSaid = at;
    const unsaid = this.unsaid;
    const more = unsaid === 0 ? '' : ` (${unsaid} more slow ${unsaid === 1 ? 'task' : 'tasks'} since the last report)`;
    this.unsaid = 0;
    console.warn(describeSlowTask(task) + more);
  }
}

let watcher: SlowTaskWatcher | undefined;

/**
 * Turns the reports on or off, or sets the threshold, in milliseconds
 * (`SLOW_TASK_MS` until set). The JSX development runtime turns them on;
 * a test that measures its own timing turns them off.
 */
export function watchSlowTasks(on: boolean | { readonly thresholdMs: number }): void {
  if (on === false) {
    watcher?.reset();
    slowTaskWatching.watch = null;
    return;
  }
  watcher ??= new SlowTaskWatcher();
  if (on !== true) {
    watcher.thresholdMs = on.thresholdMs;
  }
  slowTaskWatching.watch = watcher;
}

/**
 * Turns the reports on for a development build, unless
 * `globalThis.__GESSO_SLOW_TASKS__` was set false. The JSX development
 * runtime calls it, which a production build never loads.
 */
export function watchSlowTasksInDevelopment(): void {
  if ((globalThis as { __GESSO_SLOW_TASKS__?: unknown }).__GESSO_SLOW_TASKS__ !== false) {
    watchSlowTasks(true);
  }
}

/**
 * Whether the console says each slow task (default true while watched).
 * Off where something else shows them, as a test that asserts on them.
 */
export function saySlowTasksInConsole(on: boolean): void {
  watcher ??= new SlowTaskWatcher();
  watcher.quiet = !on;
}

/**
 * Hears every slow task on this thread. The runtime passes them to the
 * inspector; a tool may show them itself. Returns the way to stop.
 */
export function onSlowTask(listener: (task: SlowTask) => void): () => void {
  slowTaskWatching.listeners.add(listener);
  return () => slowTaskWatching.listeners.delete(listener);
}

/**
 * A slow task as the console says it: how long, then each cause on a
 * line, the most first.
 */
export function describeSlowTask(task: SlowTask): string {
  const lines = [
    `Gesso: a render-worker task (${task.label}) took ${Math.round(task.durationMs)} ms, over ${task.thresholdMs} ms. ` +
      `Hover, presses, typing and layout wait for it. Move heavy work off the render worker (a picture worker, the app worker) or split it over frames.`
  ];
  for (const cause of task.causes.slice(0, 8)) {
    const times = cause.count > 1 ? ` ×${cause.count}` : '';
    const where = cause.source === undefined ? '' : ` (${cause.source})`;
    lines.push(`  ${Math.round(cause.selfMs)} ms  ${causeName(cause)}${times}${where}`);
  }
  return lines.join('\n');
}

function causeName(cause: SlowTaskCause): string {
  switch (cause.kind) {
    case 'component':
      return `<${cause.name}> built or reconciled`;
    case 'phase':
      return `${cause.name} phase`;
    case 'font':
      return `font ${cause.name}`;
    case 'picture':
      return `picture of ${cause.name}`;
    case 'task':
      return `${cause.name} itself, outside any component or phase`;
  }
}
