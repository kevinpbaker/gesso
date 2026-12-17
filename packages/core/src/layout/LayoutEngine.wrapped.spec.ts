import { describe, expect, it } from 'vitest';

import { Box, Column, EditableText, Grid, Row, ScrollView, Text } from '../composition/UiComponents';
import type { UiElement } from '../composition/UiElement';
import { UiGraphBuilder } from '../composition/UiGraphBuilder';
import { DirtyFlags } from '../graph/DirtyFlags';
import { UiGraph } from '../graph/UiGraph';
import type { UiNode } from '../graph/UiNode';
import { UiManualFrameClock } from '../scheduler/UiFrameClock';
import { UiScheduler } from '../scheduler/UiScheduler';
import { LayoutEngine } from './LayoutEngine';
import type { LayoutRecord } from './LayoutRecord';
import { Constraints } from './LayoutTypes';
import { fr, percent } from './UiLength';

/**
 * A row or column asked again at the size it wrapped to keeps the lines
 * it has (`LayoutEngine.wrapsAround`). That is right only while nothing
 * in it would answer differently in that box, and the conditions for it
 * are easy to drop without a hand-written layout noticing: with any one
 * of them gone, every other spec of the engine passed. So each has here
 * a small tree that goes wrong without it, and a search over random trees
 * looks for the ones nobody thought of.
 *
 * Two things are asked of it: that every box ends where it does with the
 * shortcut off, and that a record whose measurement was skipped holds
 * what measuring it would have written. The second sees what has moved no
 * box yet, such as a minimum that some parent may shrink by.
 */

type Kind = 'text' | 'box' | 'column' | 'row' | 'scroll' | 'grid' | 'field';
/** A tree as data, so that one can be built twice. A share is written `'50%'`. */
interface Tree {
  readonly kind: Kind;
  readonly props: Readonly<Record<string, unknown>>;
  readonly children: readonly Tree[];
}
type Edit =
  | { readonly resize: readonly [width: number, height: number] }
  | { readonly path: readonly number[]; readonly property: string; readonly value: unknown };

const node =
  (kind: Kind) =>
  (props: Tree['props'] = {}, ...children: Tree[]): Tree => ({ kind, props, children });
const box = node('box');
const column = node('column');
const row = node('row');
const scroll = node('scroll');
const text = (words: string, props: Tree['props'] = {}): Tree => ({
  kind: 'text',
  props: { ...props, text: words },
  children: []
});
const page = (...children: Tree[]): Tree => column({ width: '100%', height: '100%' }, ...children);

const valueOf = (value: unknown): unknown =>
  typeof value === 'string' && value.endsWith('%') ? percent(Number(value.slice(0, -1))) : value;

function elementOf(tree: Tree): UiElement {
  const props = Object.fromEntries(Object.entries(tree.props).map(([name, value]) => [name, valueOf(value)]));
  const children = tree.children.map(elementOf);
  switch (tree.kind) {
    case 'text':
      return Text(props);
    case 'field':
      return EditableText({ ...props, placeholder: 'type some words here' });
    case 'box':
      return Box(props, ...children);
    case 'column':
      return Column(props, ...children);
    case 'row':
      return Row(props, ...children);
    case 'scroll':
      return ScrollView(props, ...children);
    case 'grid':
      return Grid({ ...props, columns: [fr(1), fr(1)] }, ...children);
  }
}

function edited(tree: Tree, edit: Edit): Tree {
  if ('resize' in edit) return tree;
  const [index, ...rest] = edit.path;
  return index === undefined
    ? { ...tree, props: { ...tree.props, [edit.property]: edit.value } }
    : { ...tree, children: tree.children.map((c, i) => (i === index ? edited(c, { ...edit, path: rest }) : c)) };
}

/** What a parent reads of a measured child. */
const READ = [
  'measuredWidth',
  'measuredHeight',
  'outerWidth',
  'outerHeight',
  'minContentWidth',
  'minContentHeight',
  'maxContentWidth',
  'intrinsicWidth',
  'intrinsicHeight',
  'hasBaseline',
  'baseline'
] as const;

interface Skips {
  count: number;
  /** Where a skipped measurement had left something else than a full one does. */
  readonly wrong: string[];
}

/** Has the engine measure in full, right after it, whatever it skipped. */
function checkSkips(engine: LayoutEngine, skips: Skips): void {
  const inner = engine as unknown as {
    measure(node: UiNode, constraints: Constraints): void;
    record(node: UiNode): LayoutRecord;
    wrapsAround(...args: unknown[]): boolean;
  };
  const measure = inner.measure.bind(engine);
  const wrapsAround = inner.wrapsAround.bind(engine);
  let full = false;
  inner.wrapsAround = (...args) => !full && wrapsAround(...args);
  inner.measure = (at, constraints) => {
    const rec = inner.record(at);
    const before = rec.lastConstraints;
    const dirty = rec.measureDirty;
    const measured = engine.stats.measured;
    measure(at, constraints);
    const skipped = rec.wrappedUnder === constraints && engine.stats.measured === measured;
    if (full || dirty || !skipped || before === constraints) return;
    skips.count++;
    const kept = READ.map(name => rec[name]);
    full = true;
    rec.measureDirty = true;
    measure(at, constraints);
    full = false;
    READ.forEach((name, index) => {
      const [was, is] = [Number(kept[index]), Number(rec[name])];
      if (Math.abs(was - is) > 0.02) skips.wrong.push(`${at.type} ${name}: kept ${was}, in full ${is}`);
    });
  };
}

interface Run {
  /** Every box after the mount and after each edit, one string a frame. */
  readonly frames: readonly string[];
  readonly measured: readonly number[];
}

function run(tree: Tree, edits: readonly Edit[], shortcut: boolean, skips?: Skips): Run {
  const graph = new UiGraph();
  const engine = new LayoutEngine();
  if (!shortcut) {
    Object.assign(engine, { wrapsAround: () => false });
  } else if (skips !== undefined) {
    checkSkips(engine, skips);
  }
  const clock = new UiManualFrameClock(() => {});
  let size = Constraints.tight(300, 400);
  const root = new UiGraphBuilder(graph).build(elementOf(tree));
  const scheduler = new UiScheduler({
    clock: callback => {
      clock.setCallback(callback);
      return clock;
    },
    dirty: graph.getDirtyNodes(),
    onFrame: frame => engine.layoutForFrame(frame, size, root)
  });
  graph.setDirtyListener(() => scheduler.notifyDirty());
  scheduler.notifyDirty();

  const frames: string[] = [];
  const measured: number[] = [];
  const frame = (): void => {
    if (clock.isPending) clock.tick(0);
    measured.push(engine.stats.measured);
    const lines: string[] = [];
    const visit = (at: UiNode, path: string): void => {
      const rec = engine.recordFor(at)!;
      const reach = rec.clips ? [rec.contentWidth, rec.contentHeight] : [];
      const numbers = [rec.x, rec.y, rec.width, rec.height, ...reach].map(n => Math.round(n * 10) / 10 || 0);
      lines.push(`${path} ${at.type} ${numbers.join(' ')}`);
      let index = 0;
      for (let child = at.firstChild; child !== null; child = child.nextSibling) visit(child, `${path}.${index++}`);
    };
    visit(root, 'page');
    frames.push(lines.join('\n'));
  };

  frame();
  for (const edit of edits) {
    if ('resize' in edit) {
      size = Constraints.tight(...edit.resize);
      graph.markDirty(root, DirtyFlags.Layout);
    } else {
      let at: UiNode = root;
      for (const index of edit.path) {
        at = at.firstChild!;
        for (let i = 0; i < index; i++) at = at.nextSibling!;
      }
      graph.updateProperty(at.id, edit.property, valueOf(edit.value), DirtyFlags.Layout | DirtyFlags.Content);
    }
    frame();
  }
  return { frames, measured };
}

/** The tree with its edits already in it, laid out from the start at the size it ended with. */
function fresh(tree: Tree, edits: readonly Edit[]): string {
  const size = edits.filter(edit => 'resize' in edit).slice(-1);
  return run(edits.reduce(edited, tree), size, false).frames.at(-1)!;
}

const WORDS = 'some words of several lengths that wrap onto more than one line when narrow enough'.split(' ');
const words = (count: number): string => WORDS.slice(0, count).join(' ');

describe('a row or column asked again at the size it wrapped to', () => {
  it('is not measured again', () => {
    const cards = page(
      ...Array.from({ length: 10 }, () =>
        column({ padding: 8, gap: 4 }, text('Title'), row({ gap: 4 }, text('ab'), text('cd')), text(words(12)))
      )
    );
    const on = run(cards, [{ resize: [260, 400] }], true);
    const off = run(cards, [{ resize: [260, 400] }], false);
    expect(on.frames).toEqual(off.frames);
    // The page, and ten cards of one column, one row and four texts. A
    // text in a row keeps its answer, so only eight texts of forty are not.
    expect(on.measured[1]).toBeLessThanOrEqual(1 + 10 * 4);
    expect(off.measured[1]! - on.measured[1]!).toBeGreaterThanOrEqual(20);
  });

  it.each<[condition: string, tree: Tree, ...edits: Edit[]]>([
    ['an item with a share of the height', page(row({}, text('some', { height: '50%' })))],
    ['an item with a ratio', page(row({}, text('some'), row({ aspectRatio: 2 }, box())))],
    ['something below an item sized by its height', page(row({}, text('some'), row({}, box({ aspectRatio: 0.5 }))))],
    [
      'a scroller, which is held to the height there is',
      page(row({ y: 'start' }, scroll({ padding: 4 }, text('some'))))
    ],
    [
      'a column whose item grows by part of what is left',
      page(row({}, column({ selfY: 'baseline' }, text(words(7), { flex: 1, flexGrow: 0.5, minHeight: 10 })))),
      { path: [0], property: 'height', value: 30 }
    ],
    ['a stretched item with an auto margin across', page(row({}, text('some'), box({ marginTop: 'auto' })))],
    [
      'a baseline that is a bottom edge, of a container in the line',
      page(row({ y: 'baseline' }, box(), row({ minHeight: 60 }, box())))
    ],
    [
      'a baseline that is a bottom edge, of the first item',
      page(row({ y: 'baseline' }, column({ width: '33%', height: '33%' }, row({}, box(), text('some'))), text('some')))
    ],
    [
      'something that clips, whose reach is written as it is placed',
      page(column({ maxWidth: 90 }, text('some'), column({ overflow: 'hidden' }, text('some')))),
      { resize: [340, 300] }
    ],
    [
      'a width its padding uses up',
      page(column({ width: 20, padding: 8, x: 'start' }, row({ padding: 4, x: 'center' }, text('some'))))
    ],
    ['a minimum height its items do not fill', page(column({ minHeight: 60, y: 'end' }, text('some')))],
    [
      'items taller than the height it was held to',
      page(row({ maxHeight: 15, y: 'baseline' }, column({ flex: 1, y: 'end' }, text('some'))))
    ],
    [
      'a share of a width it was first asked without',
      page(
        row({}, row({ height: '100%' }, row({ width: '50%' }, text(words(2)))), column({ width: '100%' }, text('some')))
      )
    ],
    [
      'a row that shares out the width it wrapped to',
      page(
        column(
          { aspectRatio: 2 },
          row({}, row({}, text('some', { flex: 1 }), text(words(2), { flex: 1 }))),
          text(words(6), { width: 20 })
        )
      )
    ],
    [
      'an item with a share of the width its row wrapped to',
      page(
        column(
          { aspectRatio: 2 },
          row({}, row({}, text(words(2)), text('some', { width: '100%' }))),
          text(words(6), { width: 20 })
        )
      )
    ],
    [
      'the same, its first answer recalled after a resize',
      page(
        column(
          { aspectRatio: 2 },
          row({}, row({}, text(words(2)), text('some', { width: '100%' }))),
          text(words(5), { width: 20 })
        )
      ),
      { resize: [260, 400] }
    ],
    [
      'a share of the width a box wrapped to',
      page(
        column({ aspectRatio: 2 }, row({}, box({}, text(words(2), { width: '50%' }))), text(words(6), { width: 20 }))
      )
    ],
    [
      'a box holding a share of its height and a ratio',
      page(
        column(
          { width: 40 },
          box({ selfX: 'start' }, column({ height: '50%', aspectRatio: 0.5 }, text(words(2)), text(words(3))))
        )
      )
    ],
    [
      'a box holding a share of its height',
      page(row({}, box({ minHeight: 60, selfY: 'center' }, text('some', { height: '100%' }))))
    ],
    [
      'a box holding a box that holds a ratio',
      page(row({}, text('some'), box({}, box({}, box({ minHeight: 60, aspectRatio: 2 })))))
    ],
    [
      'an answer recalled from before its row had a width',
      page(column({ aspectRatio: 2 }, text('some'), row({}, row({ padding: 8 }, text(words(6), { flexBasis: 20 })))))
    ]
  ])('is laid out in full for %s', (_, tree, ...edits) => {
    const on = run(tree, edits, true);
    const off = run(tree, edits, false);
    expect(on.frames).toEqual(off.frames);
  });

  it.each<[condition: string, tree: Tree, ...edits: Edit[]]>([
    [
      'a row that has width to share once it is stretched',
      page(row({}, column({}, text(words(4)), row({}, text(words(4), { width: 120, flexGrow: 1 })))))
    ],
    [
      'an item on the baseline by a bottom edge',
      page(row({ y: 'baseline' }, text('some'), row({ minHeight: 60 }, box({ padding: 8 }))))
    ],
    ['a text that shrinks to fit', page(row({}, text('some', { fitText: { min: 6 } })))],
    [
      'an answer recalled since, to another question',
      column(
        { width: '100%', height: '100%', y: 'stretch' },
        column({ height: 20, flex: 1 }, text('some'), row({ maxHeight: 15, overflow: 'hidden' }, text('some')))
      )
    ],
    [
      'an item whose own answer was recalled',
      column({ width: '100%', height: '100%', y: 'stretch' }, row({}, box({}, text('some', { maxWidth: '60%' })))),
      { path: [0], property: 'padding', value: 6 }
    ]
  ])('keeps nothing that measuring would change for %s', (_, tree, ...edits) => {
    const skips: Skips = { count: 0, wrong: [] };
    run(tree, edits, true, skips);
    expect(skips.wrong).toEqual([]);
  });

  it('keeps what measuring in full would write, over random trees and edits', () => {
    const skips: Skips = { count: 0, wrong: [] };
    const wrong: string[] = [];
    for (let seed = 0; seed < SEARCHED; seed++) {
      const { tree, edits } = randomCase(seed);
      run(tree, edits, true, skips);
      for (const fault of skips.wrong.splice(0)) {
        wrong.push(`seed ${seed}, ${fault}: ${JSON.stringify({ tree, edits })}`);
      }
    }
    expect(wrong).toEqual([]);
    // A search that skips nothing proves nothing.
    expect(skips.count).toBeGreaterThan(SEARCHED / 10);
  }, 30_000);

  it('ends where it does without the shortcut, over random trees and edits', () => {
    const wrong: string[] = [];
    for (let seed = 0; seed < SEARCHED; seed++) {
      const { tree, edits } = randomCase(seed);
      const on = run(tree, edits, true).frames;
      const off = run(tree, edits, false).frames;
      const at = on.findIndex((frame, index) => frame !== off[index]);
      // A few edits leave the long way round with an old size. There the
      // shortcut has to be the one that agrees with a fresh layout.
      if (at !== -1 && on[at] !== fresh(tree, edits.slice(0, at))) {
        wrong.push(`seed ${seed}, frame ${at}: ${JSON.stringify({ tree, edits })}`);
      }
    }
    expect(wrong).toEqual([]);
  }, 30_000);
});

/**
 * Enough to find, in about two seconds, the conditions that go wrong
 * often. The rare ones took a hundred thousand trees and are in the table
 * above; raise this for a change to `wrapsAround`.
 */
const SEARCHED = 1500;

function randomCase(seed: number): { tree: Tree; edits: Edit[] } {
  let state = seed;
  const random = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T>(...options: T[]): T => options[Math.floor(random() * options.length)]!;
  const chance = (share: number): boolean => random() < share;
  const length = (): number | string => pick<number | string>(20, 40, 75.5, 120, '50%', '100%', '33%');
  const some = (): string => words(1 + Math.floor(random() * WORDS.length));

  const own = (): Record<string, unknown> => {
    const props: Record<string, unknown> = {};
    const maybe = (share: number, name: string, value: () => unknown): void => {
      if (chance(share)) props[name] = value();
    };
    maybe(0.2, 'width', length);
    maybe(0.18, 'height', length);
    maybe(0.2, 'padding', () => pick(4, 8));
    maybe(0.12, 'margin', () => pick(3, 5));
    maybe(0.05, 'marginLeft', () => 'auto');
    maybe(0.04, 'marginTop', () => 'auto');
    maybe(0.15, 'flex', () => 1);
    maybe(0.08, 'flexGrow', () => pick(1, 0.5));
    maybe(0.08, 'flexShrink', () => 0);
    maybe(0.06, 'flexBasis', length);
    maybe(0.1, 'minHeight', () => pick<number | string>(10, 60, '40%'));
    maybe(0.06, 'maxHeight', () => pick(15, 50));
    maybe(0.06, 'minWidth', () => pick(10, 60));
    maybe(0.08, 'maxWidth', () => pick<number | string>(40, 90, '60%'));
    maybe(0.05, 'aspectRatio', () => pick(1, 2, 0.5));
    maybe(0.12, 'selfX', () => pick('start', 'center', 'end', 'stretch'));
    maybe(0.12, 'selfY', () => pick('start', 'center', 'end', 'stretch', 'baseline'));
    if (chance(0.04)) Object.assign(props, { position: 'absolute', top: pick(0, 5), left: 3 });
    return props;
  };
  const arranged = (): Record<string, unknown> => {
    const props = own();
    if (chance(0.4)) props.gap = 4;
    if (chance(0.35)) props.x = pick('start', 'center', 'end', 'stretch', 'space-between');
    if (chance(0.35)) props.y = pick('start', 'center', 'end', 'stretch', 'baseline', 'space-around');
    if (chance(0.08)) props.flexWrap = pick('wrap', 'wrap-reverse');
    if (chance(0.05)) props.textDirection = 'rtl';
    if (chance(0.06)) props.overflow = 'hidden';
    return props;
  };
  const grow = (depth: number): Tree => {
    const kind: Kind =
      depth === 0
        ? pick<Kind>('text', 'text', 'box', 'field')
        : pick<Kind>('column', 'column', 'row', 'row', 'row', 'text', 'box', 'scroll', 'grid');
    if (kind === 'text') return text(some(), own());
    if (kind === 'field' || (kind === 'box' && (depth === 0 || chance(0.4)))) {
      return node(kind)({ ...own(), ...(chance(0.5) ? { width: 20, height: 13 } : {}) });
    }
    const children = Array.from({ length: 1 + Math.floor(random() * 3) }, () => grow(depth - 1));
    return node(kind)(kind === 'scroll' || kind === 'grid' ? own() : arranged(), ...children);
  };

  const tree = page(grow(3));
  const places: { path: number[]; tree: Tree }[] = [];
  const visit = (at: Tree, path: number[]): void => {
    if (path.length > 0) places.push({ path, tree: at });
    at.children.forEach((child, index) => visit(child, [...path, index]));
  };
  visit(tree, []);
  const edits = Array.from({ length: 3 }, (): Edit => {
    if (chance(0.25)) return { resize: pick<[number, number]>([260, 400], [340, 300], [300, 400]) };
    const { path, tree: at } = pick(...places);
    if (at.kind === 'text' && chance(0.6)) return { path, property: 'text', value: some() };
    return chance(0.7)
      ? { path, property: pick('width', 'height'), value: pick<unknown>(undefined, 30, 90, '50%') }
      : { path, property: 'padding', value: pick(0, 6) };
  });
  return { tree, edits };
}
