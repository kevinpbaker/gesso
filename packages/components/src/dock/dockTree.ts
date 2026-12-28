/**
 * Where a `DockLayout`'s panels are, as plain data: splits, down to
 * groups of tabs. It holds keys and shares, never content, so it goes to
 * `JSON.stringify` as it is and comes back through `reviveDock`.
 *
 * Every function here returns a new tree and leaves the one it was
 * given. A tree has at most one place for a panel, and one that names a
 * panel in no place has it closed.
 */
export type DockNode = DockTabs | DockSplit;

/** Panels in one place, one shown at a time, with a tab for each. */
export interface DockTabs {
  readonly kind: 'tabs';
  /** Which group it is, for as long as it exists. Given to a group that has none. */
  readonly id?: string;
  /** The panels' keys, in the order of their tabs. */
  readonly panels: readonly string[];
  /** The panel shown. Default the first. */
  readonly active?: string;
}

/** Parts side by side (`'row'`) or one above another (`'column'`). */
export interface DockSplit {
  readonly kind: 'split';
  readonly direction: 'row' | 'column';
  readonly children: readonly DockNode[];
  /** Each child's share of the split. Default the same for each. */
  readonly sizes?: readonly number[];
}

export type DockSide = 'left' | 'right' | 'top' | 'bottom';

/** Somewhere a panel can be put. */
export type DockPlace =
  /** With a group's tabs, at `index` or the end. */
  | { readonly kind: 'tabs'; readonly group: string; readonly index?: number }
  /** In a new group beside `group`, which gives it half its room. */
  | { readonly kind: 'beside'; readonly group: string; readonly side: DockSide }
  /** In a new group along the whole of one edge. */
  | { readonly kind: 'edge'; readonly side: DockSide };

/** A group once it is in a layout: it has an id, and one of its panels is shown. */
export interface DockGroup extends DockTabs {
  readonly id: string;
  readonly active: string;
}

/** A split once it is in a layout: a share for each child, together 1. */
export interface DockParts extends DockSplit {
  readonly children: readonly DockPart[];
  readonly sizes: readonly number[];
}

export type DockPart = DockGroup | DockParts;

/** How much of the layout a panel put along an edge takes. */
const EDGE_SHARE = 0.25;

/** A group of tabs. */
export function dockTabs(panels: readonly string[], active?: string): DockTabs {
  return { kind: 'tabs', panels, ...(active === undefined ? {} : { active }) };
}

/** Parts side by side: a panel's key for a group of its own, or a group or split. */
export function dockRow(children: readonly (DockNode | string)[], sizes?: readonly number[]): DockSplit {
  return splitOf('row', children, sizes);
}

/** Parts one above another: a panel's key for a group of its own, or a group or split. */
export function dockColumn(children: readonly (DockNode | string)[], sizes?: readonly number[]): DockSplit {
  return splitOf('column', children, sizes);
}

function splitOf(
  direction: 'row' | 'column',
  children: readonly (DockNode | string)[],
  sizes?: readonly number[]
): DockSplit {
  return {
    kind: 'split',
    direction,
    children: children.map(child => (typeof child === 'string' ? dockTabs([child]) : child)),
    ...(sizes === undefined ? {} : { sizes })
  };
}

/** Every group in a tree, in reading order. */
export function groupsOf<T extends DockNode>(tree: T | null): readonly Extract<T, { kind: 'tabs' }>[] {
  const groups: DockTabs[] = [];
  const visit = (node: DockNode): void => {
    if (node.kind === 'tabs') groups.push(node);
    else node.children.forEach(visit);
  };
  if (tree !== null) visit(tree);
  return groups as unknown as readonly Extract<T, { kind: 'tabs' }>[];
}

/** The keys of the panels that are open in a layout, in reading order. */
export function openDockPanels(layout: DockNode | null): readonly string[] {
  return groupsOf(layout).flatMap(group => group.panels);
}

/**
 * The same tree with nothing in it left to chance: no panel twice, none
 * that `keep` refuses, no empty group, no split of one part or of parts
 * split the same way, an id for each group, one of its panels shown, and
 * shares that add up to 1. Null when nothing is left.
 */
export function tidyDock(tree: DockNode | null, keep: (panel: string) => boolean = () => true): DockPart | null {
  if (tree === null) return null;
  const seen = new Set<string>();
  const taken = new Set<string>();
  for (const { id } of groupsOf(tree)) if (id !== undefined) taken.add(id);
  const given = new Set<string>();
  const idFor = (group: DockTabs): string => {
    let id = group.id;
    for (let n = 1; id === undefined || given.has(id); n++) {
      id = taken.has(`g${n}`) ? undefined : `g${n}`;
    }
    given.add(id);
    taken.add(id);
    return id;
  };

  const visit = (node: DockNode): DockPart | null => {
    if (node.kind === 'tabs') {
      const panels = node.panels.filter(panel => {
        if (seen.has(panel) || !keep(panel)) return false;
        seen.add(panel);
        return true;
      });
      if (panels.length === 0) return null;
      const active = node.active !== undefined && panels.includes(node.active) ? node.active : panels[0]!;
      return { kind: 'tabs', id: idFor(node), panels, active };
    }
    const children: DockPart[] = [];
    const shares: number[] = [];
    node.children.forEach((child, index) => {
      const part = visit(child);
      if (part === null) return;
      const share = node.sizes?.[index];
      const size = share !== undefined && Number.isFinite(share) && share > 0 ? share : fairShare(node);
      if (part.kind === 'split' && part.direction === node.direction) {
        children.push(...part.children);
        shares.push(...part.sizes.map(each => each * size));
      } else {
        children.push(part);
        shares.push(size);
      }
    });
    if (children.length <= 1) return children[0] ?? null;
    const total = shares.reduce((sum, each) => sum + each, 0);
    return { kind: 'split', direction: node.direction, children, sizes: shares.map(each => each / total) };
  };
  return visit(tree);
}

/** What a child without a usable share gets: the average of those that have one. */
function fairShare(split: DockSplit): number {
  const usable = (split.sizes ?? []).filter(
    (share, index) => index < split.children.length && Number.isFinite(share) && share > 0
  );
  return usable.length === 0 ? 1 : usable.reduce((sum, each) => sum + each, 0) / usable.length;
}

/** Rebuilds a tree with `change` applied to each group; null takes the group out. */
function mapGroups(tree: DockNode, change: (group: DockTabs) => DockNode | null): DockNode | null {
  if (tree.kind === 'tabs') return change(tree);
  const children: DockNode[] = [];
  const sizes: number[] = [];
  tree.children.forEach((child, index) => {
    const next = mapGroups(child, change);
    if (next === null) return;
    children.push(next);
    sizes.push(tree.sizes?.[index] ?? fairShare(tree));
  });
  return children.length === 0 ? null : { ...tree, children, sizes };
}

/** The group a panel is in. */
export function groupWith(tree: DockPart | null, panel: string): DockGroup | undefined {
  return groupsOf(tree).find(group => group.panels.includes(panel));
}

/** A group without one of its panels, showing the one that took its place. */
function without(group: DockTabs, panel: string): DockTabs {
  const at = group.panels.indexOf(panel);
  if (at === -1) return group;
  const panels = group.panels.filter(each => each !== panel);
  const active = group.active === panel ? panels[Math.min(at, panels.length - 1)] : group.active;
  const { active: _, ...rest } = group;
  return { ...rest, panels, ...(active === undefined ? {} : { active }) };
}

/** Takes a panel out: its room goes to what was beside it. */
export function closeDockPanel(layout: DockNode | null, panel: string): DockNode | null {
  if (layout === null) return null;
  return tidyDock(mapGroups(layout, group => without(group, panel)));
}

/**
 * Shows a panel: brings its tab to the front where it is, or opens it
 * where `place` says, by default with the first group's tabs.
 */
export function showDockPanel(layout: DockNode | null, panel: string, place?: DockPlace): DockNode {
  const tree = tidyDock(layout);
  if (tree === null) return tidyDock(dockTabs([panel]))!;
  const group = groupWith(tree, panel);
  if (group !== undefined) {
    return mapGroups(tree, each => (each.id === group.id ? { ...each, active: panel } : each))!;
  }
  return moveDockPanel(tree, panel, place ?? { kind: 'tabs', group: groupsOf(tree)[0]!.id });
}

/**
 * Puts a panel somewhere, taking it from where it was, and shows it. A
 * place whose group is not there, and a panel put beside the group it is
 * alone in, change nothing.
 */
export function moveDockPanel(layout: DockNode, panel: string, place: DockPlace): DockNode {
  const tree = tidyDock(layout);
  if (tree === null) return layout;
  if (place.kind !== 'edge') {
    const target = groupsOf(tree).find(group => group.id === place.group);
    if (target === undefined) return tree;
    if (place.kind === 'beside' && target.panels.length === 1 && target.panels[0] === panel) return tree;
  }
  // Taken out first and tidied last, so the group it goes to is still there, and still where it was.
  const rest = mapGroups(tree, group => without(group, panel))!;
  if (place.kind === 'edge') {
    const start = place.side === 'left' || place.side === 'top';
    const others = tidyDock(rest);
    if (others === null) return tree;
    const added = dockTabs([panel]);
    return tidyDock({
      kind: 'split',
      direction: directionOf(place.side),
      children: start ? [added, others] : [others, added],
      sizes: start ? [EDGE_SHARE, 1 - EDGE_SHARE] : [1 - EDGE_SHARE, EDGE_SHARE]
    })!;
  }
  return tidyDock(
    mapGroups(rest, group => {
      if (group.id !== place.group) return group;
      if (place.kind === 'beside') {
        const added = dockTabs([panel]);
        const start = place.side === 'left' || place.side === 'top';
        return { kind: 'split', direction: directionOf(place.side), children: start ? [added, group] : [group, added] };
      }
      const panels = [...group.panels];
      panels.splice(Math.max(0, Math.min(place.index ?? panels.length, panels.length)), 0, panel);
      return { ...group, panels, active: panel };
    })
  )!;
}

export const directionOf = (side: DockSide): 'row' | 'column' =>
  side === 'left' || side === 'right' ? 'row' : 'column';

/**
 * A layout read back from storage, or null for what is not one: what
 * `persisted` takes as its `revive`.
 *
 *   persisted(storage, 'desk', { initial: START, revive: reviveDock })
 *
 * What it cannot use of one it leaves out. A panel that the application
 * no longer has is left out by the `DockLayout` that draws it.
 */
export function reviveDock(raw: unknown): DockNode | null {
  const read = (value: unknown, depth: number): DockNode | null => {
    if (typeof value !== 'object' || value === null || depth > 32) return null;
    const node = value as Record<string, unknown>;
    if (node.kind === 'tabs' && Array.isArray(node.panels)) {
      return {
        kind: 'tabs',
        panels: node.panels.filter(panel => typeof panel === 'string'),
        ...(typeof node.id === 'string' ? { id: node.id } : {}),
        ...(typeof node.active === 'string' ? { active: node.active } : {})
      };
    }
    if (node.kind === 'split' && Array.isArray(node.children)) {
      const sizes = Array.isArray(node.sizes) ? node.sizes : [];
      const kept = node.children
        .map((child, index) => ({ child: read(child, depth + 1), size: Number(sizes[index]) }))
        .filter((each): each is { child: DockNode; size: number } => each.child !== null);
      return {
        kind: 'split',
        direction: node.direction === 'column' ? 'column' : 'row',
        children: kept.map(each => each.child),
        sizes: kept.map(each => each.size)
      };
    }
    return null;
  };
  return tidyDock(read(raw, 0));
}

/** A box in shares of the whole layout. */
export interface DockBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The line between two parts of a split. */
export interface DockSeam {
  /** The split it is in, as the index of each child on the way to it, and which two of its children it is between. */
  readonly path: string;
  readonly index: number;
  readonly direction: 'row' | 'column';
  readonly box: DockBox;
  /** The part before it, which its value is the size of. */
  readonly before: DockPart;
  readonly after: DockPart;
  /** The split's own box, which a drag along it is a share of. */
  readonly within: DockBox;
}

/** A layout measured out: each group's box and each seam, in reading order. */
export interface DockPlan {
  readonly groups: readonly { readonly group: DockGroup; readonly box: DockBox }[];
  readonly seams: readonly DockSeam[];
  /** Groups and seams as they are read and tabbed through: a part, the seam after it, the next part. */
  readonly order: readonly ({ readonly group: string } | { readonly seam: string })[];
}

/** Names a divider. One that turns is another: what draws and moves it goes by which way it lies. */
export const seamKey = (seam: Pick<DockSeam, 'path' | 'index' | 'direction'>): string =>
  `${seam.path}:${seam.index} ${seam.direction}`;

export function planDock(tree: DockPart | null): DockPlan {
  const groups: { group: DockGroup; box: DockBox }[] = [];
  const seams: DockSeam[] = [];
  const order: ({ group: string } | { seam: string })[] = [];
  const visit = (part: DockPart, box: DockBox, path: string): void => {
    if (part.kind === 'tabs') {
      groups.push({ group: part, box });
      order.push({ group: part.id });
      return;
    }
    const row = part.direction === 'row';
    let at = 0;
    part.children.forEach((child, index) => {
      const share = part.sizes[index]!;
      visit(
        child,
        row
          ? { x: box.x + at * box.width, y: box.y, width: share * box.width, height: box.height }
          : { x: box.x, y: box.y + at * box.height, width: box.width, height: share * box.height },
        `${path}/${index}`
      );
      at += share;
      const after = part.children[index + 1];
      if (after === undefined) return;
      const seam: DockSeam = {
        path,
        index,
        direction: part.direction,
        box: row
          ? { x: box.x + at * box.width, y: box.y, width: 0, height: box.height }
          : { x: box.x, y: box.y + at * box.height, width: box.width, height: 0 },
        before: child,
        after,
        within: box
      };
      seams.push(seam);
      order.push({ seam: seamKey(seam) });
    });
  };
  if (tree !== null) visit(tree, { x: 0, y: 0, width: 1, height: 1 }, '');
  return { groups, seams, order };
}

/** How many of its smallest groups a part needs room for along `direction`. */
export function leastAlong(part: DockPart, direction: 'row' | 'column'): number {
  if (part.kind === 'tabs') return 1;
  const each = part.children.map(child => leastAlong(child, direction));
  return part.direction === direction ? each.reduce((sum, one) => sum + one, 0) : Math.max(...each);
}

/** The tree with the part before a seam given `share` of its split, and the part after it the rest of the two. */
export function resizeDock(tree: DockPart, path: string, index: number, share: number): DockPart {
  const steps = path
    .split('/')
    .filter(step => step !== '')
    .map(Number);
  const visit = (part: DockPart, depth: number): DockPart => {
    if (part.kind === 'tabs') return part;
    if (depth === steps.length) {
      const both = part.sizes[index]! + part.sizes[index + 1]!;
      return {
        ...part,
        sizes: part.sizes.map((size, at) => (at === index ? share : at === index + 1 ? both - share : size))
      };
    }
    return {
      ...part,
      children: part.children.map((child, at) => (at === steps[depth] ? visit(child, depth + 1) : child))
    };
  };
  return visit(tree, 0);
}
