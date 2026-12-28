import type { CodeChange, CodeDocument } from './document';
import type { Ranges } from './selection';

/**
 * What an edit was, for deciding whether it joins the step before it: a
 * run of typing is one step, and so is a run of deleting.
 */
export type EditKind = 'typing' | 'deleting' | 'other';

interface Step {
  readonly changes: readonly CodeChange[];
  readonly inverse: readonly CodeChange[];
}

interface Entry {
  readonly steps: Step[];
  readonly before: Ranges;
  after: Ranges;
  readonly kind: EditKind;
  at: number;
}

/** A pause longer than this ends a run of typing. */
const PAUSE_MS = 1000;
/** Steps kept. */
const MOST = 1000;

/**
 * Makes changes, which are in order and apart and all given against the
 * document as it is, and answers what would undo them.
 */
export function applyChanges(document: CodeDocument, changes: readonly CodeChange[]): readonly CodeChange[] {
  const removed: string[] = Array.from({ length: changes.length });
  // From the last to the first, so no change moves another's place.
  for (let i = changes.length - 1; i >= 0; i--) {
    removed[i] = document.replace(changes[i].from, changes[i].to, changes[i].insert);
  }
  let shift = 0;
  return changes.map((change, i) => {
    const start = change.from + shift;
    shift += change.insert.length - (change.to - change.from);
    return { from: start, to: start + change.insert.length, insert: removed[i] };
  });
}

/**
 * Undo, as the changes that take each step back rather than as copies of
 * the text: a step costs what it changed, whatever the size of the file.
 */
export class CodeHistory {
  private readonly done: Entry[] = [];
  private undone: Entry[] = [];
  /** The next edit starts a step of its own. */
  private broken = true;

  constructor(private readonly now: () => number = () => Date.now()) {}

  get canUndo(): boolean {
    return this.done.length > 0;
  }

  get canRedo(): boolean {
    return this.undone.length > 0;
  }

  record(
    changes: readonly CodeChange[],
    inverse: readonly CodeChange[],
    before: Ranges,
    after: Ranges,
    kind: EditKind
  ): void {
    const at = this.now();
    const last = this.done[this.done.length - 1];
    this.undone = [];
    if (!this.broken && last !== undefined && kind !== 'other' && last.kind === kind && at - last.at <= PAUSE_MS) {
      last.steps.push({ changes, inverse });
      last.after = after;
      last.at = at;
      return;
    }
    this.done.push({ steps: [{ changes, inverse }], before, after, kind, at });
    if (this.done.length > MOST) {
      this.done.shift();
    }
    this.broken = kind === 'other';
  }

  /** The caret was moved by itself, so what is typed next is a step of its own. */
  breakRun(): void {
    this.broken = true;
  }

  /** Takes the last step back, and answers the selections from before it; null when there is none. */
  undo(document: CodeDocument): Ranges | null {
    const entry = this.done.pop();
    if (entry === undefined) {
      return null;
    }
    for (let i = entry.steps.length - 1; i >= 0; i--) {
      applyChanges(document, entry.steps[i].inverse);
    }
    this.undone.push(entry);
    this.broken = true;
    return entry.before;
  }

  /** Makes the last undone step again, and answers the selections from after it. */
  redo(document: CodeDocument): Ranges | null {
    const entry = this.undone.pop();
    if (entry === undefined) {
      return null;
    }
    for (const step of entry.steps) {
      applyChanges(document, step.changes);
    }
    this.done.push(entry);
    this.broken = true;
    return entry.after;
  }
}
