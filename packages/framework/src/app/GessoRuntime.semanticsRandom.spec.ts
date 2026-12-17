import { BehaviorSubject, map } from 'rxjs';
import { describe, expect, it } from 'vitest';

import {
  Box,
  Button,
  Column,
  EditableText,
  Text,
  buildSemanticsTree,
  type UiGraph,
  type UiNode,
  type UiSemanticsRecord,
  type UiSemanticsUpdate
} from 'gesso-core';
import { mountRuntime } from './RuntimeTestUtils';
import { SemanticsMirror } from './SemanticsMirror';

/**
 * The tree a frame leaves behind, over many random trees and edits, is
 * the one a full walk gives, and the page's own mirror, told only what
 * changed, shows the same elements as one told everything.
 *
 * The runtime describes only what a frame touched. What it may leave
 * alone depends on the whole tree: a text is its parent's name or a
 * record of its own, a hidden or inert subtree is no record at all, a
 * disabled box is said by everything under it, and a box that means
 * nothing hands its children to whatever is above it, or to nothing.
 * So the trees here are mostly boxes that mean nothing, few words are
 * used so that labels and texts often agree, and edits come at the top
 * as often as deeper, several to a frame.
 */

/** A page with just what the mirror uses of one. */
class PageElement {
  readonly style = {};
  readonly attributes = new Map<string, string>();
  readonly children: PageElement[] = [];
  parent: PageElement | null = null;
  tabIndex = 0;
  id = '';
  private text = '';
  constructor(readonly ownerDocument: unknown) {}
  get textContent(): string {
    return this.text;
  }
  set textContent(value: string) {
    this.text = value;
    for (const child of this.children.splice(0)) child.parent = null;
  }
  get firstChild(): unknown {
    if (this.text === '') return this.children[0] ?? null;
    const write = (value: string): void => void (this.text = value);
    const read = (): string => this.text;
    return {
      nodeType: 3,
      get nodeValue() {
        return read();
      },
      set nodeValue(value: string) {
        write(value);
      }
    };
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  appendChild(child: PageElement): void {
    this.insertBefore(child, null);
  }
  insertBefore(child: PageElement, before: PageElement | null): void {
    child.remove();
    child.parent = this;
    this.children.splice(before === null ? this.children.length : this.children.indexOf(before), 0, child);
  }
  remove(): void {
    this.parent?.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }
  contains(): boolean {
    return false;
  }
  addEventListener(): void {}
  removeEventListener(): void {}
  focus(): void {}
  getBoundingClientRect(): object {
    return { left: 0, top: 0, width: 800, height: 600 };
  }
}

function page() {
  const doc: Record<string, unknown> = { defaultView: { addEventListener() {}, removeEventListener() {} } };
  doc['createElement'] = () => new PageElement(doc);
  doc['body'] = new PageElement(doc);
  const mirror = new SemanticsMirror(new PageElement(doc) as unknown as HTMLCanvasElement, { action() {} });
  const prefix = /^gesso-\d+-/;
  const shown = (element: PageElement): unknown => ({
    id: element.id.replace(prefix, ''),
    says: Object.fromEntries([...element.attributes].map(([name, value]) => [name, value.replace(prefix, '')]).sort()),
    // An element that already holds others isn't given words of its own it
    // didn't start with (`setText`), so there the two may differ.
    text: element.children.length > 0 ? undefined : element.textContent,
    children: element.children.map(shown)
  });
  return { mirror, shows: () => shown(mirror.element as unknown as PageElement) };
}

const KINDS = ['box', 'box', 'box', 'column', 'text', 'text', 'text', 'button', 'field', 'links'] as const;
const VALUES = {
  role: [undefined, undefined, undefined, undefined, 'group', 'listitem', 'list', 'option', 'heading'],
  label: [undefined, undefined, undefined, 'one', 'two'],
  text: ['', 'one', 'two', 'three'],
  visible: [true, true, true, false],
  inert: [undefined, undefined, undefined, true],
  disabled: [undefined, undefined, true],
  lang: [undefined, undefined, 'fr'],
  states: [undefined, ['selected'], ['busy', 'selected']],
  valueNow: [undefined, 1, 2],
  description: [undefined, 'more']
} as const;
type Name = keyof typeof VALUES;
const NAMES = Object.keys(VALUES) as Name[];

interface Part {
  readonly key: string;
  readonly kind: (typeof KINDS)[number];
  readonly props: Record<Name, BehaviorSubject<unknown>> & { activeDescendant: BehaviorSubject<unknown> };
  readonly children: BehaviorSubject<readonly Part[]>;
  node: UiNode | null;
}

function run(seed: number, steps: number): void {
  let state = seed * 7919 + 17;
  const random = (n: number): number => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    return (state >> 8) % n;
  };
  const pick = <T>(from: readonly T[]): T => from[random(from.length)]!;
  let made = 0;
  const make = (depth: number): Part => {
    const kind = pick(KINDS);
    const props = Object.fromEntries(
      NAMES.map(name => [
        name,
        new BehaviorSubject<unknown>(random(3) === 0 || name === 'text' ? pick<unknown>(VALUES[name]) : VALUES[name][0])
      ])
    );
    const holds = kind === 'box' || kind === 'column' || kind === 'button';
    return {
      key: `n${made++}`,
      kind,
      props: { ...props, activeDescendant: new BehaviorSubject<unknown>(undefined) } as Part['props'],
      children: new BehaviorSubject<readonly Part[]>(
        holds && depth > 0 ? Array.from({ length: random(5) }, () => make(depth - 1)) : []
      ),
      node: null
    };
  };
  const build = (part: Part): never => {
    const { text, ...props } = part.props;
    const given = { key: part.key, ref: (node: UiNode | null) => void (part.node = node), ...props } as object;
    const inside = part.children.pipe(map(children => children.map(build)));
    switch (part.kind) {
      case 'box':
        return Box(given, inside) as never;
      case 'column':
        return Column(given, inside) as never;
      case 'button':
        return Button(given, inside) as never;
      case 'field':
        return EditableText({ ...given, value: text } as never) as never;
      case 'links':
        return Text({
          ...given,
          spans: text.pipe(map(value => [{ text: `see ${value as string} ` }, { text: 'here', link: { href: '#' } }]))
        } as never) as never;
      default:
        return Text({ ...given, text } as never) as never;
    }
  };

  const top = new BehaviorSubject<readonly Part[]>(Array.from({ length: 3 + random(5) }, () => make(3)));
  const role = new BehaviorSubject<unknown>(undefined);
  const updates: UiSemanticsUpdate[] = [];
  const mounted = mountRuntime(Column({ role } as never, top.pipe(map(parts => parts.map(build)))), {
    onCreate: runtime => runtime.onSemantics(update => updates.push(update))
  });
  const told = page();
  const graph = (mounted.runtime as unknown as { graph: UiGraph }).graph;
  let held: UiNode | null = null;
  mounted.frame(0);

  const all = (): Part[] => {
    const out: Part[] = [];
    const visit = (part: Part): void => {
      out.push(part);
      part.children.value.forEach(visit);
    };
    top.value.forEach(visit);
    return out;
  };
  for (let step = 0; step < steps; step++) {
    if (step > 0) {
      // Now and then more than the runtime starts separate walks for.
      for (let edits = random(15) === 0 ? 60 : 1 + random(3); edits > 0; edits--) {
        const parts = all();
        const part = parts.length === 0 ? undefined : pick(parts);
        const holders = parts.filter(one => one.kind === 'box' || one.kind === 'column' || one.kind === 'button');
        const list = random(2) === 0 || holders.length === 0 ? top : pick(holders).children;
        const now = [...list.value];
        const what = random(12);
        if (what < 2) {
          now.splice(random(now.length + 1), 0, make(random(3)));
          list.next(now);
        } else if (what < 4) {
          now.splice(random(now.length), 1);
          list.next(now);
        } else if (what === 4) {
          now.splice(random(now.length), 0, ...now.splice(random(now.length), 1));
          list.next(now);
        } else if (what === 5) {
          list.next(now.reverse());
        } else if (what === 6 && random(6) === 0) {
          role.next(role.value === undefined ? 'main' : undefined);
        } else if (what === 7) {
          part?.props.activeDescendant.next(pick([undefined, ...parts.map(one => one.node)]) ?? undefined);
        } else if (what === 8 && held === null && part?.node != null) {
          held = part.node;
          graph.hold(held);
        } else if (part !== undefined) {
          const name = pick(NAMES);
          part.props[name].next(pick<unknown>(VALUES[name]));
        }
      }
    }
    if (held !== null && random(3) === 0) {
      graph.release(held);
      held = null;
    }
    mounted.frame();
    for (const update of updates.splice(0)) told.mirror.apply(update);
    if (held !== null) {
      // What is held waits, and is told when it is let go.
      continue;
    }
    const full = buildSemanticsTree(mounted.runtime.layoutRoot());
    const where = `seed ${seed}, step ${step}`;
    expect([...mounted.runtime.semanticsTree()], where).toEqual([...full]);
    const fresh = page();
    fresh.mirror.apply({
      patches: [...full.values()].map((node: UiSemanticsRecord) => ({ op: 'add', node }) as const),
      boxes: []
    });
    expect(told.shows(), where).toEqual(fresh.shows());
  }
  mounted.runtime.dispose();
}

describe('what a frame changed, against everything described again', () => {
  it('agrees over random trees and edits', () => {
    for (let seed = 0; seed < 60; seed++) {
      run(seed, 25);
    }
  });
});

/**
 * How much of a list the page is told of. A mirror puts what it is sent
 * at its index, one after the other, so a row that kept its place among
 * the others goes unsaid, and what is said has to be enough.
 */
describe('what the page is told when records change places', () => {
  interface Row {
    readonly key: string;
    /** Without one the row means nothing, and its lines are its parent's. */
    readonly label: BehaviorSubject<string | undefined>;
    readonly lines: readonly string[];
  }
  const row = (key: string, ...lines: string[]): Row => ({
    key,
    label: new BehaviorSubject<string | undefined>(undefined),
    lines
  });

  function list(...first: Row[]) {
    const rows = new BehaviorSubject<readonly Row[]>(first);
    const updates: UiSemanticsUpdate[] = [];
    const mounted = mountRuntime(
      Column(
        rows.pipe(
          map(all => all.map(({ key, label, lines }) => Column({ key, label }, ...lines.map(text => Text({ text })))))
        )
      ),
      { onCreate: runtime => runtime.onSemantics(update => updates.push(update)) }
    );
    const told = page();
    /** What each record is called, for the ones that have gone too. */
    const names = new Map<string, string>();
    const frame = (): string[] => {
      mounted.frame();
      for (const [id, record] of mounted.runtime.semanticsTree()) {
        names.set(id, record.label!);
      }
      const said = updates.flatMap(update => update.patches);
      for (const update of updates.splice(0)) told.mirror.apply(update);
      const fresh = page();
      fresh.mirror.apply({
        patches: [...buildSemanticsTree(mounted.runtime.layoutRoot()).values()].map(
          node => ({ op: 'add', node }) as const
        ),
        boxes: []
      });
      expect(told.shows()).toEqual(fresh.shows());
      return said.map(patch => `${patch.op} ${names.get(patch.op === 'remove' ? patch.id : patch.node.id)}`);
    };
    frame();
    return { rows, frame };
  }

  const [a, b, c, d, e, f] = ['a', 'b', 'c', 'd', 'e', 'f'].map(key => row(key, key)) as [Row, Row, Row, Row, Row, Row];

  it('says nothing of rows between one that went and one that came', () => {
    const { rows, frame } = list(a, b, c, d);
    rows.next([b, c, d, e]);
    expect(frame()).toEqual(['remove a', 'add e']);
  });

  it('says where the rows are that changed their order, and no others', () => {
    const { rows, frame } = list(a, b, c, d, e);
    rows.next([b, a, c, d, e, f]);
    expect(frame()).toEqual(['update b', 'update a', 'add f']);
    // The middle of a list turned round is where it was, and is sent too.
    rows.next([b, e, d, c, a, f]);
    expect(frame()).toEqual(['update e', 'update d', 'update c', 'update a']);
  });

  it('puts what a row holds under it when it gets a name, and back when it loses it', () => {
    const named = row('named', 'one', 'two');
    const { frame } = list(a, named, b, c);
    named.label.next('Group');
    expect(frame()).toEqual(['add Group', 'update one', 'update two']);
    // Not removed with it: they are the elements a reader may be on.
    named.label.next(undefined);
    expect(frame()).toEqual(['remove Group', 'update one', 'update two']);
  });

  it('puts a row in its place among others while what it holds is leaving them', () => {
    // Until the lines go under their row, the page still counts them
    // among the rows.
    const start = () => row('named', 'one', 'two');
    const shapes: ((named: Row) => readonly Row[])[] = [
      named => [named, b, a, c, d],
      named => [a, b, named, c, d],
      named => [e, a, named, b, c, d],
      named => [a, e, f, named, b, c, d]
    ];
    for (const shape of shapes) {
      const named = start();
      const { rows, frame } = list(named, a, b, c, d);
      named.label.next('Group');
      rows.next(shape(named));
      const said = frame();
      // What follows them all stays unsaid.
      expect(said).not.toContain('update d');
      expect(said).toContain('add Group');
    }
  });
});
