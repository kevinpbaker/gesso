import type { UiSemanticsMap, UiSemanticsRecord } from 'gesso-core';

/**
 * The outline `ui_snapshot` reads, as lines that know where they are,
 * and the two shorter answers built from it.
 *
 * A window can be long: an editor's board, every state of every
 * component on a page, its panels. Agents were seen to press one switch
 * and read some 500 lines back, most of them the same as the last time.
 * So `ui_snapshot` can read one part (`scopeOutline`), and an action
 * answers with what changed since the outline its session last read
 * (`changedOutline`). Both work on records, not on text: a line is
 * matched to the one before it by record id, which is what a ref names.
 */

/** One line of the outline: `  - button "Save" [pressed] [e4] (focused)`. */
export interface OutlineLine {
  /** The semantics record it says. */
  readonly id: string;
  readonly depth: number;
  /** The line it is under, by place in the outline; null at the top. */
  readonly parent: number | null;
  /** The record's role, or `text` for a record with a name and none. */
  readonly role: string;
  /** The accessible name, empty when it has none. */
  readonly name: string;
  readonly text: string;
  readonly focused: boolean;
}

/** What the screen shows an agent: its lines, and what a modal layer hides. */
export interface OutlineScreen {
  readonly lines: readonly OutlineLine[];
  /** The modal layer on top, when one is open: what is before it in the tree is behind it. */
  readonly modal: UiSemanticsRecord | null;
  /** Record ids behind that layer, which no line says. */
  readonly behind: ReadonlySet<string>;
}

/** Layers drawn over the window: what an action that opened one is about. */
const LAYERS = new Set(['dialog', 'alertdialog', 'menu', 'listbox']);

/** The most lines an action's answer gives before it says how to read the rest. */
export const MOST_CHANGED_LINES = 120;

/**
 * The records a person can reach: everything, or, while a record marked
 * `modal` is open, that record, what is in it, the records it is inside
 * of, and what comes after it in the tree (a layer opened over it, such
 * as its own menu). A modal layer holds the screen as a browser's modal
 * `<dialog>` does: the page under it takes no press, no wheel and no
 * focus, so an outline that listed it would offer controls nobody can
 * use.
 *
 * The newest modal layer wins, as the overlay stack does. The tree is
 * in document order and overlay layers come after the content they
 * cover, which is what "before it" relies on.
 */
export function reachableRecords(tree: UiSemanticsMap): {
  readonly tree: UiSemanticsMap;
  readonly modal: UiSemanticsRecord | null;
  readonly behind: ReadonlySet<string>;
} {
  let modal: UiSemanticsRecord | null = null;
  for (const record of tree.values()) {
    if (record.states?.includes('modal') === true) {
      modal = record;
    }
  }
  if (modal === null) {
    return { tree, modal: null, behind: new Set() };
  }
  const above = new Set<string>();
  for (let up = modal.parent; up !== null; up = tree.get(up)?.parent ?? null) {
    above.add(up);
  }
  const reachable = new Map<string, UiSemanticsRecord>();
  const behind = new Set<string>();
  let reached = false;
  for (const record of tree.values()) {
    reached ||= record.id === modal.id;
    if (reached || above.has(record.id)) {
      reachable.set(record.id, record);
    } else {
      behind.add(record.id);
    }
  }
  return { tree: reachable, modal, behind };
}

/**
 * The tree as outline lines. A record with neither a role nor a name is
 * structure, and its children are lifted to its depth.
 */
export function outlineLines(
  tree: UiSemanticsMap,
  focused: string | null,
  refOf: (id: string) => string,
  asks?: (id: string) => unknown
): OutlineLine[] {
  const placed = new Map<string, { readonly depth: number; readonly line: number | null }>();
  const lines: OutlineLine[] = [];
  for (const record of tree.values()) {
    const above = record.parent === null ? undefined : placed.get(record.parent);
    const parentDepth = above?.depth ?? -1;
    const shown = record.role !== undefined || (record.label !== undefined && record.label !== '');
    if (!shown) {
      placed.set(record.id, { depth: parentDepth, line: above?.line ?? null });
      continue;
    }
    const depth = parentDepth + 1;
    const parts = [`${'  '.repeat(depth)}- ${describeRecord(record)}`];
    if (record.states !== undefined && record.states.length > 0) {
      parts.push(`[${record.states.join(', ')}]`);
    }
    const value = valueOf(record);
    if (value !== null) {
      parts.push(`value=${JSON.stringify(value)}`);
    }
    if (record.disabled === true) {
      parts.push('(disabled)');
    }
    parts.push(`[${refOf(record.id)}]`);
    if (record.id === focused) {
      parts.push('(focused)');
    }
    if (record.role !== undefined && asks?.(record.id) !== undefined) {
      parts.push('(asks the person first)');
    }
    placed.set(record.id, { depth, line: lines.length });
    lines.push({
      id: record.id,
      depth,
      parent: above?.line ?? null,
      role: record.role ?? 'text',
      name: record.label ?? '',
      text: parts.join(' '),
      focused: record.id === focused
    });
  }
  return lines;
}

/** The screen an agent reads: the reachable records' lines, and what a modal layer hides. */
export function outlineScreen(
  tree: UiSemanticsMap,
  focused: string | null,
  refOf: (id: string) => string,
  asks?: (id: string) => unknown
): OutlineScreen {
  const reachable = reachableRecords(tree);
  return {
    lines: outlineLines(reachable.tree, focused, refOf, asks),
    modal: reachable.modal,
    behind: reachable.behind
  };
}

/** The whole screen as text, with a note of what a modal layer hides. */
export function wholeOutline(screen: OutlineScreen): string {
  return [
    ...modalNote(screen),
    ...(screen.lines.length === 0 ? ['(the screen announces nothing)'] : screen.lines.map(line => line.text))
  ].join('\n');
}

/** Says what a modal layer hides, when one does. */
function modalNote(screen: OutlineScreen): string[] {
  if (screen.modal === null || screen.behind.size === 0) {
    return [];
  }
  return [
    `(The ${describeRecord(screen.modal)} is modal: what is behind it takes no input until it closes, and is left out.)`
  ];
}

/** A line and everything under it, by place in the outline. */
function subtree(lines: readonly OutlineLine[], at: number): number[] {
  const out = [at];
  for (let next = at + 1; next < lines.length && lines[next]!.depth > lines[at]!.depth; next++) {
    out.push(next);
  }
  return out;
}

/** The lines above one, outermost first. */
function ancestors(lines: readonly OutlineLine[], at: number): number[] {
  const out: number[] = [];
  for (let up = lines[at]!.parent; up !== null; up = lines[up]!.parent) {
    out.unshift(up);
  }
  return out;
}

/** Lines by place, once each, in the outline's order. */
function said(lines: readonly OutlineLine[], places: Iterable<number>): string[] {
  return [...new Set(places)].sort((a, b) => a - b).map(at => lines[at]!.text);
}

/** What part of the screen `ui_snapshot` was asked for. */
export interface OutlineScope {
  /** A record id: that control and what is in it. */
  readonly id?: string;
  /** How the agent named it, for what it is told when it is not there. */
  readonly ref?: string;
  /** Part of a name, ignoring case: what is under each control or group named so. */
  readonly within?: string;
  /** Only the lines of this role. */
  readonly role?: string;
}

/**
 * Part of the screen: under the control `id`, or under each line whose
 * name has `within` in it; then, with `role`, only the lines of that
 * role there, each on its own at no depth. The whole screen when none
 * is given.
 */
export function scopeOutline(screen: OutlineScreen, scope: OutlineScope): string {
  const { lines } = screen;
  let places: number[] = lines.map((_line, at) => at);
  const where: string[] = [];
  if (scope.id !== undefined) {
    const at = lines.findIndex(line => line.id === scope.id);
    const named = scope.ref ?? scope.id;
    if (at === -1) {
      return screen.behind.has(scope.id) && screen.modal !== null
        ? `${named} is behind the ${describeRecord(screen.modal)}, which is modal: it takes no input until that closes.`
        : `Nothing on the screen has the ref ${named} now. Read ui_snapshot again for current refs.`;
    }
    places = subtree(lines, at);
    where.push(`under ${named}`);
  }
  const within = scope.within?.trim() ?? '';
  if (within !== '') {
    const wanted = within.toLowerCase();
    const holders = places.filter(at => lines[at]!.name.toLowerCase().includes(wanted));
    if (holders.length === 0) {
      return `Nothing on the screen is named “${within}”${where.length === 0 ? '' : ` ${where.join(' ')}`}. Read ui_snapshot without within to see the names.`;
    }
    // The outermost of each: a match inside another's lines is already in them.
    const inside = new Set(holders.flatMap(at => subtree(lines, at).slice(1)));
    places = holders.filter(at => !inside.has(at)).flatMap(at => subtree(lines, at));
    where.push(`within “${within}”`);
  }
  const role = scope.role?.trim() ?? '';
  if (role !== '') {
    const flat = places.filter(at => lines[at]!.role === role).map(at => lines[at]!.text.trimStart());
    where.push(`of role ${role}`);
    return [...modalNote(screen), flat.length === 0 ? `(nothing ${where.join(' ')})` : flat.join('\n')].join('\n');
  }
  const kept = said(lines, places);
  return [...modalNote(screen), kept.length === 0 ? '(the screen announces nothing here)' : kept.join('\n')].join('\n');
}

/** What an agent's session last read of the screen: each line's text, by record id. */
export type OutlineMemory = ReadonlyMap<string, string>;

/** What to keep of a screen for the next answer to compare with. */
export function rememberOutline(screen: OutlineScreen): OutlineMemory {
  return new Map(screen.lines.map(line => [line.id, line.text.trim()]));
}

/**
 * What an action's answer says: the lines that are new or changed since
 * `last`, each with the lines it is under, the control acted on and what
 * has focus, and the lines that went. A line behind a modal layer that
 * opened has not gone, only been covered, and is not counted. With no
 * `last` to compare with, the newest layer open over the window, else
 * the whole screen.
 */
export function changedOutline(last: OutlineMemory | undefined, screen: OutlineScreen, acted?: string): string {
  const { lines } = screen;
  const marked = lines
    .map((line, at) => (line.id === acted || line.focused ? at : -1))
    .filter(at => at !== -1)
    .flatMap(at => [...ancestors(lines, at), at]);
  const note = modalNote(screen);
  if (last === undefined) {
    const layer = lines.findLastIndex(
      (line, at) => LAYERS.has(line.role) && !ancestors(lines, at).some(up => LAYERS.has(lines[up]!.role))
    );
    if (layer === -1) {
      return capped(note, lines.length === 0 ? ['(the screen announces nothing)'] : lines.map(line => line.text));
    }
    return capped(
      [...note, `The ${lines[layer]!.role} on top (full: true for the whole window):`],
      said(lines, [...subtree(lines, layer), ...marked])
    );
  }
  const changed = lines.flatMap((line, at) => (last.get(line.id) === line.text.trim() ? [] : [at]));
  const now = new Set(lines.map(line => line.id));
  const gone = [...last]
    .filter(([id]) => !now.has(id) && !screen.behind.has(id))
    .map(([, text]) => text.replace(/^- /, ''));
  const goneLine =
    gone.length === 0
      ? []
      : [
          `Gone: ${gone.length} line${gone.length === 1 ? '' : 's'}${gone.length > 8 ? `, among them ${gone.slice(0, 8).join('; ')}` : `: ${gone.join('; ')}`}.`
        ];
  const places = [...changed.flatMap(at => [...ancestors(lines, at), at]), ...marked];
  if (changed.length === 0) {
    return [...note, 'Nothing else on the screen changed.', ...said(lines, places), ...goneLine].join('\n');
  }
  return capped(
    [
      ...note,
      `What changed (${changed.length} line${changed.length === 1 ? '' : 's'}, with the lines around them; full: true for the whole outline):`
    ],
    said(lines, places),
    goneLine
  );
}

/** Lines up to `MOST_CHANGED_LINES`, then how many more and how to read them. */
function capped(head: readonly string[], lines: readonly string[], tail: readonly string[] = []): string {
  const shown =
    lines.length > MOST_CHANGED_LINES
      ? [
          ...lines.slice(0, MOST_CHANGED_LINES),
          `… ${lines.length - MOST_CHANGED_LINES} more lines: read one part with ui_snapshot and ref, within or role.`
        ]
      : lines;
  return [...head, ...shown, ...tail].join('\n');
}

export function describeRecord(record: UiSemanticsRecord): string {
  const name = record.label === undefined || record.label === '' ? '' : ` ${JSON.stringify(record.label)}`;
  return `${record.role ?? 'text'}${name}`;
}

function valueOf(record: UiSemanticsRecord): string | null {
  if (record.valueText !== undefined && record.valueText !== record.label) {
    return record.valueText;
  }
  if (record.valueNow !== undefined) {
    return String(record.valueNow);
  }
  return null;
}
