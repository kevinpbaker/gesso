import type { UiSemanticsMap, UiSemanticsRecord } from './UiSemanticsTree';

/**
 * What changed in the semantics tree between two frames.
 *
 * `add` and `update` carry the whole record rather than a delta: the
 * records are small, the consumer is a DOM mirror that sets attributes
 * from them, and a whole record cannot be applied out of order into
 * something half-updated. `remove` carries only the id, since a
 * removed subtree's records are each removed in their own patch.
 *
 * A record whose index moved only because a sibling came or went is
 * not sent, and one that only changed places is (see `dropIndexShifts`). A consumer that applies removals,
 * then adds and updates in order, placing each at its index, keeps its
 * children in order without them.
 */
export type UiSemanticsPatch =
  | { readonly op: 'add'; readonly node: UiSemanticsRecord }
  | { readonly op: 'update'; readonly node: UiSemanticsRecord }
  | { readonly op: 'remove'; readonly id: string };

/**
 * Diffs two semantics maps.
 *
 * Removals come first so a consumer never holds two records claiming
 * the same parent and index; adds and updates follow in document
 * order, which is the order `buildSemanticsTree` produced them in, so
 * a mirror can append as it reads.
 */
export function diffSemantics(previous: UiSemanticsMap, next: UiSemanticsMap): UiSemanticsPatch[] {
  const patches: UiSemanticsPatch[] = [];
  for (const id of previous.keys()) {
    if (!next.has(id)) {
      patches.push({ op: 'remove', id });
    }
  }
  for (const [id, record] of next) {
    const before = previous.get(id);
    if (before === undefined) {
      patches.push({ op: 'add', node: record });
      continue;
    }
    if (!recordsEqual(before, record)) {
      patches.push({ op: 'update', node: record });
    }
  }
  return patches;
}

/**
 * Drops the updates that only renumber a record that is where a mirror
 * has it, and adds those a mirror needs that changed in nothing but their
 * place. `patches` are what `diffSemantics` gives for the same two maps,
 * and both maps are in document order, as `buildSemanticsTree` makes them.
 *
 * A record carries its index among its siblings, so inserting one near
 * the top of a list changes the index of every record after it, and
 * each of those used to go out as an update: 4,266 patches for one
 * paragraph inserted in a 5,000-line document, every one of them
 * crossing to the main thread and rewriting a mirror element. They say
 * nothing a mirror needs. It applies removals, then adds in document
 * order at their indices, so the elements that stayed are already in
 * the right order around the ones that came and went.
 *
 * Where siblings that stayed changed their order among themselves, what
 * a mirror needs is every child from the first out of place to the last
 * (`childrenOutOfPlace`), and that includes one that kept its index and
 * so has no patch at all: the middle of a list turned round. Left out, it
 * stayed where it was and the next was put before it, and five rows
 * turned round read e, d, b, a, c.
 *
 * The records keep their new indices; this only chooses the patches.
 */
export function dropIndexShifts(
  previous: UiSemanticsMap,
  next: UiSemanticsMap,
  patches: readonly UiSemanticsPatch[]
): UiSemanticsPatch[] {
  // The parents some of whose children were renumbered: the order of the
  // children that stayed under a parent cannot change without that. Only
  // these are looked at, for speed; another has nothing out of place.
  const touched = new Set<string | null>();
  for (const patch of patches) {
    if (patch.op === 'update' && previous.get(patch.node.id)?.index !== patch.node.index) {
      touched.add(patch.node.parent);
    }
  }
  if (touched.size === 0) {
    return [...patches];
  }
  const was = childrenOf(previous, touched);
  const is = childrenOf(next, touched);
  const resent = new Set<string>();
  for (const [parent, after] of is) {
    // What a mirror holds once the removals are done: a child on its way
    // to another parent is still there until its own turn.
    const held = (was.get(parent) ?? []).filter(id => next.has(id));
    childrenOutOfPlace(held, after, resent);
  }
  const out: UiSemanticsPatch[] = [];
  const said = new Map<string, UiSemanticsPatch>();
  for (const patch of patches) {
    if (patch.op === 'remove') {
      out.push(patch);
    } else {
      said.set(patch.node.id, patch);
    }
  }
  for (const record of next.values()) {
    const patch = said.get(record.id);
    if (patch === undefined) {
      if (resent.has(record.id)) {
        out.push({ op: 'update', node: record });
      }
    } else if (resent.has(record.id) || !onlyIndexMoved(previous.get(record.id), record)) {
      out.push(patch);
    }
  }
  return out;
}

/** The children of each of `parents` that has any, in document order. */
function childrenOf(tree: UiSemanticsMap, parents: ReadonlySet<string | null>): Map<string | null, string[]> {
  const out = new Map<string | null, string[]>();
  for (const record of tree.values()) {
    if (!parents.has(record.parent)) {
      continue;
    }
    let list = out.get(record.parent);
    if (list === undefined) {
      out.set(record.parent, (list = []));
    }
    list.push(record.id);
  }
  return out;
}

/**
 * Adds to `out` the children of one parent that a mirror has to be told
 * the place of, though they were there before. `before` is what it holds
 * once the removals are done, `after` what it has to end up with.
 *
 * It places what it is sent in order, each at its index. Those that kept
 * their order need no telling, whatever came and went between them. Where
 * some changed it, every child from the first out of place to the last is
 * sent: one left out between them would stay where it was. And a child on
 * its way to another parent is still in the list, and still counted,
 * until its own turn comes, so then everything between the first change
 * and the last is.
 */
export function childrenOutOfPlace(before: readonly string[], after: readonly string[], out: Set<string>): void {
  let start = 0;
  while (start < before.length && before[start] === after[start]) {
    start++;
  }
  let end = 0;
  while (end < Math.min(before.length, after.length) - start && before.at(-1 - end) === after.at(-1 - end)) {
    end++;
  }
  const old = before.slice(start, before.length - end);
  const next = after.slice(start, after.length - end);
  if (old.length === 0 || next.length === 0) {
    return;
  }
  const was = new Set(old);
  const is = new Set(next);
  const stayed = next.filter(id => was.has(id));
  const inOrder = old.filter(id => is.has(id));
  if (inOrder.length < old.length) {
    for (const id of next) {
      out.add(id);
    }
    return;
  }
  const first = stayed.findIndex((id, i) => id !== inOrder[i]);
  if (first < 0) {
    return;
  }
  const last = stayed.findLastIndex((id, i) => id !== inOrder[i]);
  for (const id of next.slice(next.indexOf(stayed[first]!), next.indexOf(stayed[last]!) + 1)) {
    out.add(id);
  }
}

/** Whether two records differ in their index and in nothing else. */
function onlyIndexMoved(before: UiSemanticsRecord | undefined, after: UiSemanticsRecord): boolean {
  if (before === undefined || before.parent !== after.parent || before.index === after.index) {
    return false;
  }
  return recordsEqual({ ...before, index: after.index }, after);
}

/** Structural equality over the record's flat, pruned members. */
export function recordsEqual(a: UiSemanticsRecord, b: UiSemanticsRecord): boolean {
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) {
    return false;
  }
  for (const key of aKeys) {
    const left = (a as unknown as Record<string, unknown>)[key];
    const right = (b as unknown as Record<string, unknown>)[key];
    if (key === 'states') {
      const leftStates = left as readonly string[];
      const rightStates = right as readonly string[] | undefined;
      if (
        rightStates === undefined ||
        leftStates.length !== rightStates.length ||
        leftStates.some((state, index) => state !== rightStates[index])
      ) {
        return false;
      }
      continue;
    }
    if (!Object.is(left, right)) {
      return false;
    }
  }
  return true;
}
