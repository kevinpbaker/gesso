import type { UiNode } from '../graph/UiNode';
import { UiNodeType } from '../graph/UiNodeType';
import type {
  UiAutocomplete,
  UiOrientation,
  UiRole,
  UiSemanticState,
  UiSemanticStates,
  UiLiveRegion
} from '../properties/UiSemantics';
import { isScrollContainer, scrollLeaderOf } from '../layout/Scrollbars';
import { textInputOf } from '../editing/UiTextInput';
import { maskText } from '../editing/UiEditable';
import { normalizeStates } from '../properties/UiSemantics';
import type { UiResolvedTextSpan, UiTextLink } from '../properties/UiTextStyle';
import { resolvedSpansOf, textContentOf } from '../properties/UiTextStyle';
import { UiProperties } from '../properties/UiProperty';
import { resolveProperty } from '../properties/UiPropertyResolver';

/**
 * One node of the semantics tree, flattened.
 *
 * Flat rather than nested because the consumer is a diff: a record
 * carries its parent and its position among its semantic siblings, so
 * two frames' maps can be compared key by key without walking two
 * trees in step. `parent` is null for a root-level record.
 *
 * Geometry is deliberately absent. A record changes when what the node
 * *means* changes; where it sits changes on every scrolled frame, and
 * F6b's mirror can read a box from the layout engine by id when it
 * needs one. Keeping them apart is what makes "no semantics changed"
 * a cheap and true statement.
 */
export interface UiSemanticsRecord {
  readonly id: string;
  readonly parent: string | null;
  /** Position among the records sharing this parent. */
  readonly index: number;
  readonly role?: UiRole;
  /** The accessible name: an explicit `label`, else the node's text. */
  readonly label?: string;
  readonly description?: string;
  /** Announced on change without focus; see `UiProperties.live`. */
  readonly live?: UiLiveRegion;
  /** Sorted and de-duplicated, so declaration order does not diff. */
  readonly states?: readonly UiSemanticState[];
  readonly disabled?: true;
  readonly valueNow?: number;
  readonly valueMin?: number;
  readonly valueMax?: number;
  readonly valueText?: string;
  readonly posInSet?: number;
  readonly setSize?: number;
  /** How deep a treeitem sits, 1 for a root. */
  readonly level?: number;
  /** A row's 1-based place among all its grid's rows, mounted or not. */
  readonly rowIndex?: number;
  /** A cell's 1-based place among all its grid's columns, mounted or not. */
  readonly columnIndex?: number;
  /** How many rows a grid holds in all; -1 when not known. */
  readonly rowCount?: number;
  /** How many columns a grid holds in all; -1 when not known. */
  readonly columnCount?: number;
  /** The record id of the descendant that's active while this one keeps focus. */
  readonly activeDescendant?: string;
  /** The record id of what this one shows or changes, such as the list a combobox opens. */
  readonly controls?: string;
  /** What a field offers as it's typed into. */
  readonly autocomplete?: UiAutocomplete;
  /** Which way it runs, when not the way its role assumes. */
  readonly orientation?: UiOrientation;
  /**
   * The language it is in (`UiProperties.lang`, inherited), as a BCP 47
   * tag; absent for the page's. Carried on every record under a `lang`,
   * not only the one that set it, because a record's parent is the
   * nearest *semantic* ancestor and need not be the node that did.
   */
  readonly lang?: string;
}

/** Insertion-ordered: iterating the map walks the tree in document order. */
export type UiSemanticsMap = ReadonlyMap<string, UiSemanticsRecord>;

/**
 * The roles a node type carries without being asked.
 *
 * A `Button` is a button whether or not the component that built it
 * said so — which is what makes "every component emits semantics"
 * achievable rather than aspirational. Everything else states its own
 * role or is transparent.
 */
const IMPLICIT_ROLES: Partial<Record<UiNodeType, UiRole>> = {
  [UiNodeType.Button]: 'button',
  [UiNodeType.EditableText]: 'textbox'
};

/**
 * Roles whose descendants say nothing of their own.
 *
 * ARIA calls these "children presentational": the text inside a button
 * is how the button is named, not a paragraph next to it, and a screen
 * reader that announced both would say everything twice. The list is
 * ARIA's, narrowed to the roles `UiRole` has, plus `menuitem`: ARIA
 * names a menu item from its contents but stops short of marking its
 * children presentational, and the only difference that makes here is
 * a row whose label is on the tree twice.
 *
 * The other roles ARIA names from their contents are deliberately out.
 * A `listitem`, a `cell` or a `row` holds content rather than being
 * spelled by it, and a button inside one has to stay a record of its
 * own.
 */
const PRESENTATIONAL_CHILDREN: ReadonlySet<UiRole> = new Set<UiRole>([
  'button',
  'checkbox',
  'image',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'progressbar',
  'radio',
  'separator',
  'slider',
  'switch',
  'tab'
]);

/**
 * Builds the semantics tree under `root`.
 *
 * Four rules, in order:
 *
 *   1. A node is a **semantics node** when it declares a `role` or a
 *      `label`, or its type has an implicit role, or it is a `Text`
 *      with text that no ancestor has claimed as its name. Everything
 *      else is transparent: its children attach to the nearest
 *      semantics ancestor, so wrapping a button in three boxes for
 *      layout does not put three nodes in front of a screen reader.
 *   2. A semantics node's name is its `label` if it has one, else the
 *      text it and its non-semantic descendants draw. Text used that
 *      way is *claimed*: it does not also become a record, so a
 *      `Button(Text('Save'))` is one node named "Save", not two.
 *   3. An invisible subtree is not in the tree at all. A disabled one
 *      is, carrying `disabled` — unavailable is a thing to announce,
 *      hidden is not.
 *   4. A node that **scrolls** and has nothing to say is still a record,
 *      with no role and no name (`isBareScroller`). A screen reader asks
 *      whatever holds an element to bring it into view, so what holds it
 *      has to be there to be asked. It changes nothing else: text inside
 *      it is what it would be without it.
 */
export function buildSemanticsTree(root: UiNode, memory?: SemanticsMemory): Map<string, UiSemanticsRecord> {
  return walk(root, null, false, memory);
}

/**
 * What a walk leaves behind for the next one, so a structural change can
 * be described without walking everything again.
 *
 * `described` is every node a walk has given a record, so a record is
 * only ever taken back by the node that earned it: an id can come back
 * on a new node once its old one has gone. `spans` is, for every node
 * without a record of its own, which records it contributed to the
 * record above it: the first, by id, and how many. An untouched
 * transparent subtree (a block of a long document, say) is then
 * renumbered as a run of its parent's children instead of walked.
 */
export interface SemanticsMemory {
  readonly described: WeakSet<UiNode>;
  readonly spans: WeakMap<UiNode, SemanticsSpan>;
}

export interface SemanticsSpan {
  readonly parent: string | null;
  readonly first: string | null;
  readonly count: number;
}

export function semanticsMemory(): SemanticsMemory {
  return { described: new WeakSet(), spans: new WeakMap() };
}

/**
 * The records one subtree contributes, as if walked in place.
 *
 * For re-describing what changed without rebuilding the whole tree.
 * `node` keeps the `parent` and `index` its existing record has, and
 * everything below it is walked exactly as `buildSemanticsTree` would:
 * a descendant's index is counted among the semantic children of
 * whatever inside this subtree claims it, so the numbering is the same
 * one a full walk produces.
 *
 * **That only holds when `node` itself carries a record.** A
 * transparent node's children attach to its nearest semantic ancestor
 * and are numbered among that ancestor's *other* children too — nodes
 * outside this subtree — so a walk that started here would number them
 * from zero and disagree with the tree. Null says so, and the caller
 * has to rebuild the whole tree instead.
 *
 * `inert` is whether an ancestor above this subtree is disabled, which
 * only the caller can know.
 */
export function buildSemanticsSubtree(
  node: UiNode,
  parent: string | null,
  index: number,
  inert: boolean,
  memory?: SemanticsMemory
): Map<string, UiSemanticsRecord> | null {
  const records = walk(node, parent, inert, memory);
  const own = records.get(node.id);
  if (own === undefined) {
    return null;
  }
  // The walk numbered it from zero, knowing nothing of its siblings.
  records.set(node.id, { ...own, index });
  return records;
}

/**
 * What a walk after a structural change may take from the tree it is
 * replacing.
 *
 * `previous` is the last tree's records by id; their indices may be out
 * of date, so a record's place is read from `childrenOf`, its parent's
 * children in order, and `positionOf`.
 *
 * `changed` is every node that changed and every node above one, so a
 * subtree whose root isn't in it took no children, lost none, and holds
 * nothing that was given another property. `meaning` is the nodes whose
 * own meaning may have changed, which can reach everything under them:
 * a disabled box says so on every record inside.
 */
export interface SemanticsReuse {
  readonly previous: ReadonlyMap<string, UiSemanticsRecord>;
  readonly childrenOf: (parent: string | null) => readonly string[];
  readonly positionOf: (parent: string | null, id: string) => number;
  readonly memory: SemanticsMemory;
  readonly changed: ReadonlySet<UiNode>;
  readonly meaning: ReadonlySet<UiNode>;
}

/** What a walk after a structural change found. */
export interface SemanticsRewalk {
  /** The records described afresh, with their indices. */
  readonly records: Map<string, UiSemanticsRecord>;
  /** For each record the walk went inside, its children's ids in order. */
  readonly children: Map<string | null, string[]>;
  /** Records taken back as they were, subtrees and all, without being described. */
  readonly kept: Set<string>;
  /** Every record the walk put somewhere, in document order, with where. */
  readonly placed: readonly SemanticsPlacement[];
}

export interface SemanticsPlacement {
  readonly id: string;
  readonly parent: string | null;
  readonly index: number;
}

/**
 * Walks a subtree again after the shape of the tree changed inside it,
 * describing only what changed.
 *
 * A full walk asks every node what it means, and moves every record
 * whose siblings moved. After a block is inserted in a long document
 * nearly every node means what it did. So the record of a node that isn't
 * in `reuse.changed` is taken back as it was, and an untouched transparent
 * subtree (one with no record of its own, like a block of the document)
 * is taken back as the run of its parent's children it contributed last
 * time, without being walked into. Nothing taken back is renumbered:
 * the caller learns where everything went from `children` and `placed`.
 *
 * `node` has to carry a record, as for `buildSemanticsSubtree`; null
 * otherwise. `semanticsOwnerOf` finds one, and where there is none above
 * a change, `rewalkSemanticsRoot` walks from the top.
 */
export function rewalkSemantics(
  node: UiNode,
  parent: string | null,
  index: number,
  inert: boolean,
  reuse: SemanticsReuse
): SemanticsRewalk | null {
  const result: SemanticsRewalk = { records: new Map(), children: new Map(), kept: new Set(), placed: [] };
  walk(node, parent, inert, reuse.memory, reuse, result);
  const own = result.records.get(node.id);
  if (own === undefined) {
    return null;
  }
  result.records.set(node.id, { ...own, index });
  (result.placed as SemanticsPlacement[])[0] = { id: node.id, parent, index };
  return result;
}

/**
 * `rewalkSemantics` from the root of the tree, which needs no record:
 * nothing is above it, so the records it hands up are the top level, all
 * of them, and are numbered as a full walk numbers them.
 */
export function rewalkSemanticsRoot(root: UiNode, reuse: SemanticsReuse): SemanticsRewalk {
  const result: SemanticsRewalk = { records: new Map(), children: new Map(), kept: new Set(), placed: [] };
  walk(root, null, false, reuse.memory, reuse, result);
  if (result.records.has(root.id)) {
    result.children.set(null, [root.id]);
  } else if (!result.children.has(null)) {
    result.children.set(null, []);
  }
  return result;
}

/**
 * The nearest node at or above `node` that a walk can start from: it has
 * a record in `previous`, and a walk of the whole tree would give it one
 * now. Null when there is none, and the walk has to start at the root.
 *
 * Whether a node gets a record is its own doing, but for a plain text,
 * which may have just become the name of the record above it, or only
 * repeat its label.
 */
export function semanticsOwnerOf(node: UiNode, previous: UiSemanticsMap): UiNode | null {
  for (let current: UiNode | null = node; current !== null; current = current.parent) {
    if (
      previous.has(current.id) &&
      current.properties.get('visible') !== false &&
      current.properties.get('inert') !== true &&
      (!namesItsParent(current) || isProseOfItsOwn(current))
    ) {
      return current;
    }
  }
  return null;
}

/** Whether a node with no role and no label is a text that nothing above it claims. */
function isProseOfItsOwn(node: UiNode): boolean {
  if (node.type !== UiNodeType.Text || accessibleText(node) === undefined) {
    return false;
  }
  let above = node.parent;
  while (above !== null && namesItsParent(above)) {
    above = above.parent;
  }
  return above === null || !claimedByName(above, node);
}

function walk(
  root: UiNode,
  rootParent: string | null,
  rootInert: boolean,
  memory?: SemanticsMemory,
  reuse?: SemanticsReuse,
  rewalk?: SemanticsRewalk
): Map<string, UiSemanticsRecord> {
  const records = rewalk?.records ?? new Map<string, UiSemanticsRecord>();
  const childCounts = new Map<string | null, number>();
  /** Each parent's children so far, in order: for spans, and for a rewalk's result. */
  const given = rewalk?.children ?? new Map<string | null, string[]>();
  const placed = rewalk?.placed as SemanticsPlacement[] | undefined;
  const tracking = memory !== undefined || rewalk !== undefined;

  const nextIndex = (parent: string | null): number => {
    const index = childCounts.get(parent) ?? 0;
    childCounts.set(parent, index + 1);
    return index;
  };
  const note = (parent: string | null, id: string, index: number): void => {
    if (!tracking) {
      return;
    }
    let list = given.get(parent);
    if (list === undefined) {
      given.set(parent, (list = []));
    }
    list.push(id);
    placed?.push({ id, parent, index });
  };
  /** Takes back a record nothing changed, subtree and all. */
  const keep = (id: string, parent: string | null): void => {
    note(parent, id, nextIndex(parent));
    rewalk!.kept.add(id);
  };
  /**
   * Takes back everything an untouched transparent node contributed, as
   * a run of its parent's old children, without walking into it. False
   * when its span can't be trusted, and it is walked.
   */
  const keepSpan = (node: UiNode, parent: string | null): boolean => {
    const span = memory!.spans.get(node);
    if (span === undefined || span.parent !== parent) {
      return false;
    }
    if (span.count === 0) {
      return true;
    }
    const at = span.first === null ? -1 : reuse!.positionOf(parent, span.first);
    if (at < 0) {
      return false;
    }
    const ids = reuse!.childrenOf(parent).slice(at, at + span.count);
    if (ids.length !== span.count) {
      return false;
    }
    for (const id of ids) {
      keep(id, parent);
    }
    return true;
  };

  /** `afresh`: something above this node changed what everything under it means. */
  const visit = (node: UiNode, parent: string | null, inert: boolean, afresh: boolean): void => {
    if (node.properties.get('visible') === false || node.properties.get('inert') === true) {
      return;
    }
    const disabled = inert || node.properties.get('disabled') === true;
    if (reuse !== undefined && !afresh && node !== root && !reuse.changed.has(node)) {
      if (memory!.described.has(node) && reuse.previous.has(node.id)) {
        keep(node.id, parent);
        return;
      }
      if (keepSpan(node, parent)) {
        return;
      }
    }
    const record = describe(node, parent, disabled, nextIndex);
    if (record === null) {
      const start = childCounts.get(parent) ?? 0;
      for (let child = node.firstChild; child !== null; child = child.nextSibling) {
        visit(child, parent, disabled, afresh || reuse?.meaning.has(node) === true);
      }
      if (memory !== undefined) {
        const count = (childCounts.get(parent) ?? 0) - start;
        memory.spans.set(node, { parent, first: count === 0 ? null : given.get(parent)![start]!, count });
      }
      return;
    }
    const below = afresh || (reuse?.meaning.has(node) === true && !saysTheSameBelow(node, record, reuse));
    memory?.described.add(node);
    if (node !== root) {
      note(parent, record.id, record.index);
    } else {
      placed?.push({ id: record.id, parent, index: record.index });
    }
    if (rewalk !== undefined && !given.has(record.id)) {
      given.set(record.id, []);
    }
    const runs = linkRunsOf(node);
    if (runs.length > 0) {
      // A paragraph with links is mirrored run by run: the prose
      // between the links and each link itself become records of their
      // own, in reading order, and the paragraph keeps no name. A
      // screen reader then reaches the link the way it reaches one in
      // a page, rather than hearing its words go by inside a sentence
      // it cannot act on.
      records.set(record.id, paragraphOf(record));
      appendTextRuns(node, record.id, runs, records);
      if (tracking) {
        for (let run = 0; ; run++) {
          const id = `${record.id}${TEXT_RUN_ID_SEPARATOR}${run}`;
          const added = records.get(id);
          if (added === undefined) {
            break;
          }
          note(record.id, id, added.index);
        }
      }
    } else {
      records.set(record.id, record);
    }
    const bare = isBareScroller(node);
    for (let child = node.firstChild; child !== null; child = child.nextSibling) {
      if (!bare && claimedByName(node, child)) {
        warnIfFocusableInside(node, child);
        // Text gathered into a list item's or a cell's name is spoken
        // for, but a button beside that text is not: a row of a list
        // with its own Delete stays a row with a button in it.
        if (!presentational(node)) {
          visitWithin(child, record.id, disabled, below);
        }
        continue;
      }
      visit(child, record.id, disabled, below);
    }
  };
  /**
   * The nodes under a child whose text named its parent that are
   * records of their own (a button, a link, a field), each as a child
   * of that parent. The text itself is the parent's name already.
   */
  const visitWithin = (node: UiNode, parent: string, inert: boolean, afresh: boolean): void => {
    if (node.properties.get('visible') === false || node.properties.get('inert') === true) {
      return;
    }
    const disabled = inert || node.properties.get('disabled') === true;
    // What it contributed is no longer noted, so what was noted before
    // must not be taken back once the text beside it has gone.
    memory?.spans.delete(node);
    const below = afresh || reuse?.meaning.has(node) === true;
    for (let child = node.firstChild; child !== null; child = child.nextSibling) {
      if (namesItsParent(child)) {
        visitWithin(child, parent, disabled, below);
      } else {
        visit(child, parent, disabled, below);
      }
    }
  };

  visit(root, rootParent, rootInert, false);
  return records;
}

/**
 * Whether a record that changed says the same about what is under it, so
 * that the records there stand: a grid whose active cell moved, or a
 * field whose value did. What reaches down is the role, which can have
 * kept everything inside from being looked at, and being disabled, which
 * every record inside repeats. So does the language, but a new one marks
 * each node it reaches; and whose name a text is, which the label can
 * change, is asked anew of every child of a node that is described.
 */
function saysTheSameBelow(node: UiNode, record: UiSemanticsRecord, reuse: SemanticsReuse): boolean {
  const before = reuse.previous.get(node.id);
  return before !== undefined && before.role === record.role && before.disabled === record.disabled;
}

/** A node's language for its record: inherited, and absent where it is the page's. */
function langOf(node: UiNode): string | undefined {
  const lang = resolveProperty(node, UiProperties.lang);
  return lang === undefined || lang === '' ? undefined : lang;
}

/**
 * Whether an ancestor of `node` is disabled, which every record in its
 * subtree inherits.
 *
 * A full walk carries this down; a subtree walk has to look it up.
 */
export function semanticsInertAbove(node: UiNode): boolean {
  for (let current = node.parent; current !== null; current = current.parent) {
    if (current.properties.get('disabled') === true) {
      return true;
    }
  }
  return false;
}

/**
 * The record for a node, or null when the node is transparent.
 */
function describe(
  node: UiNode,
  parent: string | null,
  disabled: boolean,
  nextIndex: (parent: string | null) => number
): UiSemanticsRecord | null {
  const role = (node.properties.get('role') as UiRole | undefined) ?? IMPLICIT_ROLES[node.type as UiNodeType];
  const declaredLabel = node.properties.get('label') as string | undefined;
  const isText = node.type === UiNodeType.Text;
  // Decided before the name is gathered, and that order is the whole
  // cost of this walk.
  //
  // `accessibleText` recurses through every descendant that names its
  // parent and joins what it finds, so on a plain container it reads
  // the entire subtree and allocates the joined string. A node with no
  // role, no label and no text of its own is transparent *whatever*
  // that string says — so computing it first meant every box in the
  // tree gathered the text of everything beneath it and then threw the
  // answer away. On the benchmark list that was the root joining two
  // thousand titles, each row joining its own, and so on down: the
  // walk was quadratic in the depth of transparent wrappers, and
  // rebuilding the tree for one changed label cost 3.2 ms.
  //
  // Asking the cheap question first — three property reads and a type
  // check — leaves the name to the nodes that can actually carry one.
  if (role === undefined && declaredLabel === undefined && !isText) {
    return isBareScroller(node) ? { id: node.id, parent, index: nextIndex(parent) } : null;
  }
  const name = declaredLabel ?? accessibleText(node);
  // Prose with nothing else to say is still a record: a screen reader
  // has to be able to read the page, not only operate it. A Text node
  // with no text left is not prose, and says nothing.
  if (role === undefined && declaredLabel === undefined && name === undefined) {
    return null;
  }
  // Only the fields that have a value, so records compare and serialise
  // small, and always in this order. Written one by one: filling in every
  // field and copying out the ones with a value was a quarter of a frame
  // that described a large page.
  const record: { -readonly [Field in keyof UiSemanticsRecord]: UiSemanticsRecord[Field] } = {
    id: node.id,
    parent,
    index: nextIndex(parent)
  };
  if (role !== undefined) record.role = role;
  if (name !== undefined) record.label = name;
  const properties = node.properties;
  const description = properties.get('description') as string | undefined;
  if (description !== undefined) record.description = description;
  const live = properties.get('live') as UiLiveRegion | undefined;
  if (live !== undefined) record.live = live;
  const states = properties.get('states') as UiSemanticStates | undefined;
  if (states !== undefined && states.length > 0) record.states = normalizeStates(states);
  if (disabled) record.disabled = true;
  const valueNow = properties.get('valueNow') as number | undefined;
  if (valueNow !== undefined) record.valueNow = valueNow;
  const valueMin = properties.get('valueMin') as number | undefined;
  if (valueMin !== undefined) record.valueMin = valueMin;
  const valueMax = properties.get('valueMax') as number | undefined;
  if (valueMax !== undefined) record.valueMax = valueMax;
  const valueText = valueTextOf(node);
  if (valueText !== undefined) record.valueText = valueText;
  const posInSet = properties.get('posInSet') as number | undefined;
  if (posInSet !== undefined) record.posInSet = posInSet;
  const setSize = properties.get('setSize') as number | undefined;
  if (setSize !== undefined) record.setSize = setSize;
  const level = properties.get('level') as number | undefined;
  if (level !== undefined) record.level = level;
  const rowIndex = properties.get('rowIndex') as number | undefined;
  if (rowIndex !== undefined) record.rowIndex = rowIndex;
  const columnIndex = properties.get('columnIndex') as number | undefined;
  if (columnIndex !== undefined) record.columnIndex = columnIndex;
  const rowCount = properties.get('rowCount') as number | undefined;
  if (rowCount !== undefined) record.rowCount = rowCount;
  const columnCount = properties.get('columnCount') as number | undefined;
  if (columnCount !== undefined) record.columnCount = columnCount;
  const activeDescendant = (properties.get('activeDescendant') as UiNode | null | undefined)?.id;
  if (activeDescendant !== undefined) record.activeDescendant = activeDescendant;
  const controls = (properties.get('controls') as UiNode | null | undefined)?.id;
  if (controls !== undefined) record.controls = controls;
  const autocomplete = properties.get('autocomplete') as UiAutocomplete | undefined;
  if (autocomplete !== undefined) record.autocomplete = autocomplete;
  const orientation = properties.get('orientation') as UiOrientation | undefined;
  if (orientation !== undefined) record.orientation = orientation;
  const lang = langOf(node);
  if (lang !== undefined) record.lang = lang;
  return record;
}

/**
 * Whether a node has a record only because it scrolls: it declares
 * neither a role nor a label. One that follows another's scroll
 * (`scrollWith`) is moved by that one and not a scroller itself.
 */
function isBareScroller(node: UiNode): boolean {
  return (
    isScrollContainer(node) &&
    node.properties.get('role') === undefined &&
    node.properties.get('label') === undefined &&
    IMPLICIT_ROLES[node.type as UiNodeType] === undefined &&
    node.type !== UiNodeType.Text &&
    scrollLeaderOf(node) === null
  );
}

/**
 * An editable's content is its value, not its name, and it is held on
 * the node as `value` — the property the app sets and `onInput`
 * reports. An explicit `valueText` overrides it.
 */
function valueTextOf(node: UiNode): string | undefined {
  const declared = node.properties.get('valueText') as string | undefined;
  if (declared !== undefined) {
    return declared;
  }
  if (node.type === UiNodeType.EditableText) {
    const value = (node.properties.get('value') as string | undefined) ?? '';
    // A secret field's value is the mask it draws, as a password
    // input's is in the browser's own accessibility tree: how long it
    // is, never what it says. The record crosses to the main thread
    // and into the DOM, and the text must reach neither.
    return node.properties.get('secret') === true ? maskText(value) : value;
  }
  return undefined;
}

/**
 * The text a node draws, including the text of transparent
 * descendants, joined by spaces. Stops at a descendant that is a
 * semantics node of its own, which has its own name to say.
 */
function accessibleText(node: UiNode): string | undefined {
  if (node.type === UiNodeType.EditableText) {
    return undefined;
  }
  const parts: string[] = [];
  const own = textContentOf(node);
  if (own.length > 0) {
    parts.push(own);
  }
  for (let child = node.firstChild; child !== null; child = child.nextSibling) {
    if (!namesItsParent(child)) {
      continue;
    }
    const text = accessibleText(child);
    if (text !== undefined) {
      parts.push(text);
    }
  }
  const joined = parts.join(' ').trim();
  return joined.length > 0 ? joined : undefined;
}

/**
 * Whether a child's text belongs to its parent's name rather than to
 * a record of its own: it must be visible and say nothing itself.
 */
function namesItsParent(child: UiNode): boolean {
  if (child.properties.get('visible') === false || child.properties.get('inert') === true) {
    return false;
  }
  if (child.properties.get('role') !== undefined || child.properties.get('label') !== undefined) {
    return false;
  }
  return IMPLICIT_ROLES[child.type as UiNodeType] === undefined;
}

/**
 * Whether a child is already spoken for by its parent.
 *
 * Either because the parent's name was built from its text, or because
 * the parent's role makes its whole subtree presentational — a labelled
 * button still hides the glyph inside it — or because the parent is a
 * `textInput` surface, whose text the editing proxy carries. A labelled *container*
 * (a form, a list, a dialog) claims nothing: its label names it, and
 * its children are the content that label introduces. Except a text
 * that only repeats the label, which is the label drawn.
 */
function claimedByName(parent: UiNode, child: UiNode): boolean {
  if (presentational(parent)) {
    return true;
  }
  if (textInputOf(parent) !== undefined) {
    // A surface that keeps its own text (`textInput`) is read through the
    // editing proxy, whose value is that text; what it draws is the same
    // text again, as a code editor's lines are, and announcing both says
    // everything twice. It also keeps a keystroke that redraws hundreds
    // of runs from rewriting as many elements of the mirror.
    return true;
  }
  const label = parent.properties.get('label') as string | undefined;
  if (label !== undefined) {
    // A text that only says the label again is the label, drawn: a tree
    // row labelled "src" that draws "src" is one node, not "src, src".
    return child.type === UiNodeType.Text && accessibleText(child) === label;
  }
  return namesItsParent(child) && accessibleText(child) !== undefined;
}

/** Whether a node's role makes its whole subtree presentational: a button, a tab, a menu item. */
function presentational(node: UiNode): boolean {
  const role = (node.properties.get('role') as UiRole | undefined) ?? IMPLICIT_ROLES[node.type as UiNodeType];
  return role !== undefined && PRESENTATIONAL_CHILDREN.has(role);
}

/** The parents already warned about, so a tree built every frame says it once. */
const warnedPresentational = new WeakSet<UiNode>();
/** How much of a presentational subtree is looked through for a focusable node. */
const PRESENTATIONAL_LOOK = 64;

/**
 * Warns, once, of a focusable node inside a role whose children are
 * presentational: a button inside a button. ARIA hides it, so it gets
 * no record, and Tab stops on it with nothing for a screen reader to
 * say, which nothing else reports until a Tab walk finds the silence.
 * The fix is to make the two siblings: the outer control beside the
 * inner ones rather than around them.
 */
function warnIfFocusableInside(parent: UiNode, child: UiNode): void {
  if (warnedPresentational.has(parent)) {
    return;
  }
  const role = parent.properties.get('role') as UiRole | undefined;
  if (role === undefined || !PRESENTATIONAL_CHILDREN.has(role)) {
    return;
  }
  const stack: UiNode[] = [child];
  for (let looked = 0; stack.length > 0 && looked < PRESENTATIONAL_LOOK; looked++) {
    const node = stack.pop()!;
    if (node.properties.get('focusable') === true) {
      warnedPresentational.add(parent);
      const name = (parent.properties.get('label') as string | undefined) ?? '';
      const inner = (node.properties.get('label') as string | undefined) ?? '';
      console.warn(
        `A focusable node${inner === '' ? '' : ` ('${inner}')`} is inside a ${role}${name === '' ? '' : ` ('${name}')`}, whose children are presentational: it gets no semantics, and Tab stops on it in silence. Make it a sibling of the ${role} instead.`
      );
      return;
    }
    for (let next = node.firstChild; next !== null; next = next.nextSibling) {
      stack.push(next);
    }
  }
}

// ---------------------------------------------------------------------------
// Runs
// ---------------------------------------------------------------------------

/**
 * Separates a run record's id from its node's.
 *
 * A run is not a node and has no id of its own, so it borrows its
 * paragraph's and adds its position. Nothing generates a node id
 * containing this character, and the shape is what lets the framework
 * route an action on a run back to the paragraph that owns it.
 */
export const TEXT_RUN_ID_SEPARATOR = '#run';

/** The paragraph a run record belongs to, and which run it is; null for any other id. */
export function textRunOfRecordId(id: string): { nodeId: string; index: number } | null {
  const at = id.lastIndexOf(TEXT_RUN_ID_SEPARATOR);
  if (at < 0) {
    return null;
  }
  const index = Number(id.slice(at + TEXT_RUN_ID_SEPARATOR.length));
  return Number.isInteger(index) && index >= 0 ? { nodeId: id.slice(0, at), index } : null;
}

/** The runs of a node's paragraph that are links; empty when none are. */
function linkRunsOf(node: UiNode): readonly UiResolvedTextSpan[] {
  const spans = resolvedSpansOf(node);
  for (const span of spans) {
    if (span.link !== undefined) {
      return spans;
    }
  }
  return EMPTY_SPANS;
}

const EMPTY_SPANS: readonly UiResolvedTextSpan[] = [];

/**
 * The paragraph a run-mirrored node becomes: a `paragraph` unless it
 * said what it was, and named by what it contains rather than by a
 * label, so its text is not read twice.
 */
function paragraphOf(record: UiSemanticsRecord): UiSemanticsRecord {
  const { label: _label, ...rest } = record;
  return { ...rest, role: record.role ?? 'paragraph' };
}

/**
 * One record per stretch of the paragraph, in reading order: prose
 * where no link covers it, a `link` where one does.
 *
 * A link's name is its `label` when it has one, because "here" and
 * "read more" are links a screen reader user cannot tell apart, and
 * its text otherwise.
 */
function appendTextRuns(
  node: UiNode,
  parent: string,
  spans: readonly UiResolvedTextSpan[],
  records: Map<string, UiSemanticsRecord>
): void {
  const text = textContentOf(node);
  let index = 0;
  const push = (from: number, to: number, link: UiTextLink | undefined): void => {
    const value = text.slice(from, to);
    if (link === undefined && value.trim().length === 0) {
      // Whitespace between two links is not something to announce.
      return;
    }
    const id = `${node.id}${TEXT_RUN_ID_SEPARATOR}${index}`;
    records.set(id, {
      id,
      parent,
      index,
      role: link === undefined ? undefined : 'link',
      label: link?.label ?? value
    });
    index++;
  };
  let at = 0;
  for (const span of spans) {
    if (span.link === undefined) {
      continue;
    }
    push(at, span.start, undefined);
    push(span.start, span.end, span.link);
    at = span.end;
  }
  push(at, text.length, undefined);
}
