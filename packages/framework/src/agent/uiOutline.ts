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

/** What the screen shows an agent: its lines, and what modal layers hide. */
export interface OutlineScreen {
  readonly lines: readonly OutlineLine[];
  /** The modal layer on top, when one is open: what is before it in the tree is behind it. */
  readonly modal: UiSemanticsRecord | null;
  /** Record ids behind a modal layer, which no line says, each with the layer it is behind. */
  readonly behind: ReadonlyMap<string, UiSemanticsRecord>;
  /** Every modal layer that hides something, in the tree's order: more than one when each holds a part of the window. */
  readonly modals: readonly UiSemanticsRecord[];
  /** The ids of modal layers held in a part of the window (`ModalBound`): not on top of the window, only of that part. */
  readonly bounded: ReadonlySet<string>;
}

/** Layers drawn over the window: what an action that opened one is about. */
const LAYERS = new Set(['dialog', 'alertdialog', 'menu', 'listbox']);

/** Roles that hold a part of the window: where an action's first answer looks around the control acted on. */
const AREAS = new Set([
  ...LAYERS,
  'group',
  'region',
  'toolbar',
  'tabpanel',
  'form',
  'navigation',
  'list',
  'radiogroup',
  'tablist',
  'menubar',
  'grid',
  'tree'
]);

/** The most lines an action's answer gives before it says how to read the rest. */
export const MOST_CHANGED_LINES = 120;

/**
 * Where a modal record holds the screen: a test of whether another
 * record is in the same bounded part of the window, or null when it
 * holds the whole window. An `OverlayScope` is such a part: a dialog
 * opened in one of a design tool's frames is modal in that frame and
 * leaves the tool around it, and every other frame, to the person, as
 * its focus trap does.
 */
export type ModalBound = (modal: string) => ((id: string) => boolean) | null;

/**
 * Whether the node behind record `id` is inside the node `ancestor`,
 * however many nodes with no record of their own are between them. What
 * finds the records a modal leaves in reach when what it `controls` is
 * such a node: a plain row a `Tour` lights, whose buttons are records
 * and the row is not.
 */
export type NodeWithin = (id: string, ancestor: string) => boolean;

/**
 * The records a person can reach: everything, or, while a record marked
 * `modal` is open, that record, what is in it, the records it is inside
 * of, and what comes after it in the tree (a layer opened over it, such
 * as its own menu). A modal layer holds the screen as a browser's modal
 * `<dialog>` does: the page under it takes no press, no wheel and no
 * focus, so an outline that listed it would offer controls nobody can
 * use.
 *
 * A modal record that `controls` another leaves that record, and what
 * is in it, in reach: a `Tour`'s card controls the element lit in its
 * hole, which a person can still press through the dim. With `within`,
 * what it controls may be a node with no record of its own, such as a
 * plain row of buttons: the records inside that node stay in reach.
 *
 * Any record can be modal: Gesso's `Dialog`, `Drawer` and
 * `CommandPalette` are, and so is a node given `states: ['modal']`, as a
 * mock draws a dialog in place. The tree is in document order, which is
 * the order things are painted in: an overlay layer comes after the
 * content it covers, and so does a node drawn over its earlier siblings
 * (one raised with `zIndex` over later ones is the exception). The
 * newest modal layer wins, as the overlay stack does. With `boundOf`, a
 * modal inside a bounded part of the window hides only what is before
 * it in that part.
 */
export function reachableRecords(
  tree: UiSemanticsMap,
  boundOf?: ModalBound,
  within?: NodeWithin
): {
  readonly tree: UiSemanticsMap;
  readonly modal: UiSemanticsRecord | null;
  readonly behind: ReadonlyMap<string, UiSemanticsRecord>;
  readonly modals: readonly UiSemanticsRecord[];
  readonly bounded: ReadonlySet<string>;
} {
  const records = [...tree.values()];
  const modalPlaces = records.flatMap((record, at) => (record.states?.includes('modal') === true ? [at] : []));
  if (modalPlaces.length === 0) {
    return { tree, modal: null, behind: new Map(), modals: [], bounded: new Set() };
  }
  const behind = new Map<string, UiSemanticsRecord>();
  const hiding: UiSemanticsRecord[] = [];
  const bounded = new Set<string>();
  let wholeWindow: UiSemanticsRecord | null = null;
  // Newest first, so a record behind two layers is said to be behind the one on top.
  for (const place of modalPlaces.toReversed()) {
    const modal = records[place]!;
    if (behind.has(modal.id)) {
      // Itself behind a newer layer: what it covers is covered by that one too.
      continue;
    }
    const inBound = boundOf?.(modal.id) ?? null;
    if (inBound !== null) bounded.add(modal.id);
    const above = new Set<string>();
    for (let up = modal.parent; up !== null; up = tree.get(up)?.parent ?? null) {
      above.add(up);
    }
    // What the modal record controls stays in reach: a tour's card controls the element lit in its hole.
    const spared = modal.controls;
    const isSpared = (record: UiSemanticsRecord): boolean => {
      if (spared === undefined) return false;
      for (let at: string | null = record.id; at !== null; at = tree.get(at)?.parent ?? null) {
        if (at === spared) return true;
      }
      return within?.(record.id, spared) === true;
    };
    let hid = false;
    for (let at = 0; at < place; at++) {
      const record = records[at]!;
      if (above.has(record.id) || behind.has(record.id) || (inBound !== null && !inBound(record.id))) continue;
      if (isSpared(record)) continue;
      behind.set(record.id, modal);
      hid = true;
    }
    if (hid) {
      hiding.unshift(modal);
      wholeWindow ??= inBound === null ? modal : null;
    }
  }
  if (behind.size === 0) {
    return { tree, modal: null, behind, modals: [], bounded };
  }
  const reachable = new Map<string, UiSemanticsRecord>();
  for (const record of records) {
    if (!behind.has(record.id)) reachable.set(record.id, record);
  }
  return { tree: reachable, modal: wholeWindow ?? hiding.at(-1) ?? null, behind, modals: hiding, bounded };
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
  asks?: (id: string) => unknown,
  boundOf?: ModalBound,
  within?: NodeWithin
): OutlineScreen {
  const reachable = reachableRecords(tree, boundOf, within);
  return {
    lines: outlineLines(reachable.tree, focused, refOf, asks),
    modal: reachable.modal,
    behind: reachable.behind,
    modals: reachable.modals,
    bounded: reachable.bounded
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
  if (screen.modals.length > 1) {
    // Grouped by name: a board draws one state at several sizes, each with its own copy of the dialog.
    const counts = new Map<string, number>();
    for (const modal of screen.modals) {
      const named = describeRecord(modal);
      counts.set(named, (counts.get(named) ?? 0) + 1);
    }
    const kinds = [...counts].map(([named, count]) => (count === 1 ? named : `${named} ×${count}`));
    const named = kinds.slice(0, 4).join('; ');
    const more = kinds.length > 4 ? ` and ${kinds.length - 4} more` : '';
    return [
      `(${screen.modals.length} modal layers are open, each over its own part of the window (${named}${more}): ` +
        'what is behind each takes no input until it closes, and is left out.)'
    ];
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
      const cover = screen.behind.get(scope.id);
      return cover !== undefined
        ? `${named} is behind the ${describeRecord(cover)}, which is modal: it takes no input until that closes.`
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
 * the part of the window around the control acted on (the nearest
 * group, toolbar, list or other area it is in), else the whole screen.
 * A modal layer held in a part of the window (a dialog in one of a
 * design tool's frames) is not over the window.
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
      (line, at) =>
        LAYERS.has(line.role) &&
        !screen.bounded.has(line.id) &&
        !ancestors(lines, at).some(up => LAYERS.has(lines[up]!.role) || screen.bounded.has(lines[up]!.id))
    );
    if (layer === -1) {
      // The part of the window the control acted on is in, rather than all of it: an editor's window is hundreds of lines.
      const actedAt = lines.findIndex(line => line.id === acted);
      const at = actedAt !== -1 ? actedAt : lines.findIndex(line => line.focused);
      const area = at === -1 ? undefined : ancestors(lines, at).findLast(up => AREAS.has(lines[up]!.role));
      if (at !== -1) {
        const around =
          area !== undefined
            ? subtree(lines, area)
            : lines.flatMap((line, place) => (line.parent === lines[at]!.parent ? subtree(lines, place) : []));
        return capped(
          [...note, `Around the control acted on (full: true for the whole window):`],
          said(lines, [...ancestors(lines, at), ...around, ...marked])
        );
      }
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
