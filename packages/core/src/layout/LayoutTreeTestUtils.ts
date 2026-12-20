import { Box, Column, EditableText, Grid, Row, ScrollView, Text } from '../composition/UiComponents';
import type { UiElement } from '../composition/UiElement';
import { shownChildren } from '../composition/UiPageScroll';
import { UiGraphBuilder } from '../composition/UiGraphBuilder';
import { DirtyFlags } from '../graph/DirtyFlags';
import { UiGraph } from '../graph/UiGraph';
import type { UiNode } from '../graph/UiNode';
import { UiManualFrameClock } from '../scheduler/UiFrameClock';
import { UiScheduler } from '../scheduler/UiScheduler';
import { LayoutEngine } from './LayoutEngine';
import { Constraints } from './LayoutTypes';
import { fr, percent } from './UiLength';

/**
 * Trees as data, for the specs that lay one tree out in two ways and
 * compare, and that look for what nobody thought of among random ones.
 */

export type Kind = 'text' | 'box' | 'column' | 'row' | 'scroll' | 'grid' | 'field';
/** A tree as data, so that one can be built twice. A share is written `'50%'`. */
export interface Tree {
  readonly kind: Kind;
  readonly props: Readonly<Record<string, unknown>>;
  readonly children: readonly Tree[];
}
export type Edit =
  | { readonly resize: readonly [width: number, height: number] }
  | { readonly path: readonly number[]; readonly property: string; readonly value: unknown };

export const node =
  (kind: Kind) =>
  (props: Tree['props'] = {}, ...children: Tree[]): Tree => ({ kind, props, children });
export const box = node('box');
export const column = node('column');
export const row = node('row');
export const scroll = node('scroll');
export const text = (words: string, props: Tree['props'] = {}): Tree => ({
  kind: 'text',
  props: { ...props, text: words },
  children: []
});
export const page = (...children: Tree[]): Tree => column({ width: '100%', height: '100%' }, ...children);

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

export function edited(tree: Tree, edit: Edit): Tree {
  if ('resize' in edit) return tree;
  const [index, ...rest] = edit.path;
  return index === undefined
    ? { ...tree, props: { ...tree.props, [edit.property]: edit.value } }
    : { ...tree, children: tree.children.map((c, i) => (i === index ? edited(c, { ...edit, path: rest }) : c)) };
}

export interface Run {
  /** Every box after the mount and after each edit, one string a frame. */
  readonly frames: readonly string[];
  readonly measured: readonly number[];
}

/** Lays a tree out and then makes each edit, a frame apiece. `prepare` is given the engine before the first. */
export function runTree(tree: Tree, edits: readonly Edit[], prepare: (engine: LayoutEngine) => void = () => {}): Run {
  const graph = new UiGraph();
  const engine = new LayoutEngine();
  prepare(engine);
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
      // By the children as written: a page-scrolled view's are in the box the builder put them in.
      for (const index of edit.path) {
        at = shownChildren(at)[index]!;
      }
      graph.updateProperty(at.id, edit.property, valueOf(edit.value), DirtyFlags.Layout | DirtyFlags.Content);
    }
    frame();
  }
  return { frames, measured };
}

const WORDS = 'some words of several lengths that wrap onto more than one line when narrow enough'.split(' ');
export const words = (count: number): string => WORDS.slice(0, count).join(' ');

/** A small tree with props of every kind that sizes a box, and three edits to it. The same for the same seed. */
export function randomCase(seed: number): { tree: Tree; edits: Edit[] } {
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
