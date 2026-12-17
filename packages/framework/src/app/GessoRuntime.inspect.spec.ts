import { describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, map } from 'rxjs';

import {
  Box,
  Button,
  Column,
  createElement,
  Text,
  UiNodeType,
  darkTheme,
  defineModifier,
  hoverable,
  animateLayout,
  cubicBezier,
  fade,
  interactive,
  keyframes,
  motion,
  stagger,
  swipeToDismiss,
  noKeyModifiers,
  scaleFrom,
  sharedElement,
  slideUp,
  transform
} from 'gesso-core';
import { AnimatedList } from '../AnimatedList';
import { Component } from '../Component';
import { Define } from '../decorators';
import { createComponent } from '../createComponent';
import type { Inputs } from '../FunctionComponent';
import type { UiElement, UiNode } from 'gesso-core';
import { formatNodeReport, printPropValue } from './NodeReport';
import { InspectionService } from './InspectionService';
import { Presence } from '../Presence';
import { mountRuntime } from './RuntimeTestUtils';

/**
 * the inspector: what a node is, as plain data.
 *
 * Driven through a real runtime because every source the report reads
 * belongs to one: the graph's bindings, the builder's modifier sets and
 * the resolver's component hosts are each private to a different object
 * and none of them is reachable from a spec that stubbed the others.
 */
const writer = defineModifier<{ property: string; value: unknown }>({
  name: 'writer',
  attach(host, args) {
    host.set(args.property, args.value);
  }
});

@Define('inspected-card')
class InspectedCard extends Component {
  override render(): UiElement {
    return Box({ width: 120, height: 40 }, Text({ text: 'inside' }));
  }
}

describe('inspectNode', () => {
  it('says what the node is and how big it is', () => {
    const mounted = mountRuntime(Column({ padding: 10 }, Box({ width: 120, height: 40 })));
    mounted.frame();
    const node = mounted.runtime.debugRoot().firstChild!;

    const report = mounted.runtime.inspectNode(node);

    expect(report.type).toBe('box');
    expect(report.box).toEqual({ x: 10, y: 10, width: 120, height: 40 });
    expect(report.explanation).toContain('width  120');
  });

  it('names a prop the element was written with that no element has, which it is drawn without', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const mounted = mountRuntime(
        Column(
          { padding: 10 },
          createElement(UiNodeType.Column, { borders: { bottom: { width: 1 } }, padding: 4 } as never)
        )
      );
      mounted.frame();
      const node = mounted.runtime.debugRoot().firstChild!;
      expect(mounted.runtime.inspectNode(node).unknownProps).toEqual([{ name: 'borders' }]);
      expect(mounted.runtime.inspectNode(mounted.runtime.debugRoot()).unknownProps).toBeUndefined();
    } finally {
      warn.mockRestore();
    }
  });

  it('names the component that rendered the node, and the one above it', () => {
    const mounted = mountRuntime(Column({}, createComponent(InspectedCard)));
    mounted.frame();
    const card = mounted.runtime.debugRoot().firstChild!.firstChild!;

    const report = mounted.runtime.inspectNode(card);

    expect(report.type).toBe('box');
    expect(report.owners.map(owner => owner.name)).toEqual(['inspected-card']);
  });

  it("reports what each owner's parent supplied for its inputs, as plain data", () => {
    function Field(
      inputs: Inputs<{ label: string; count: number; required: boolean; trailing?: UiElement; onEdit?: () => void }>
    ) {
      return Column({}, Text({ text: inputs.label }), inputs.trailing.value ?? Box({}));
    }
    const mounted = mountRuntime(
      Column(
        {},
        createComponent(Field, {
          label: 'Email',
          count: 3,
          required: true,
          trailing: Box({ width: 24, height: 24 }),
          onEdit: () => {}
        })
      )
    );
    mounted.frame();
    let column = mounted.runtime.debugRoot().firstChild!;
    while (column.firstChild !== null && column.type !== 'column') {
      column = column.firstChild;
    }
    const field = column.type === 'column' ? column : mounted.runtime.debugRoot().firstChild!.firstChild!;

    const report = mounted.runtime.inspectNode(field.firstChild ?? field);

    // The handler is left out: nothing about it is data.
    expect(report.owners[0]).toMatchObject({
      name: 'Field',
      inputs: { label: 'Email', count: 3, required: true, trailing: { element: true } }
    });
    expect(report.owners[0]!.inputs).not.toHaveProperty('onEdit');
  });

  it('has no owner for a node the application wrote out itself', () => {
    const mounted = mountRuntime(Column({}, Box({ width: 10, height: 10 })));
    mounted.frame();

    const report = mounted.runtime.inspectNode(mounted.runtime.debugRoot().firstChild!);

    expect(report.owners).toEqual([]);
  });

  it('marks a property a modifier is writing, and says what the element declared', () => {
    const mounted = mountRuntime(
      Column({}, Box({ width: 120, height: 40, modifiers: [writer({ property: 'width', value: 200 })] }))
    );
    mounted.frame();

    const report = mounted.runtime.inspectNode(mounted.runtime.debugRoot().firstChild!);
    const width = report.props.find(prop => prop.name === 'width');

    expect(width).toMatchObject({ value: '200', origin: 'modifier' });
    expect(width?.source).toBe('set by writer (declared 120)');
  });

  it('marks a bound property as bound', () => {
    const width = new BehaviorSubject(60);
    const mounted = mountRuntime(Column({}, Box({ width, height: 40 })));
    mounted.frame();

    const report = mounted.runtime.inspectNode(mounted.runtime.debugRoot().firstChild!);

    expect(report.props.find(prop => prop.name === 'width')).toMatchObject({ value: '60', origin: 'binding' });
  });

  it('names the stream feeding a bound property, what it last said and when', () => {
    // The three things "bound" never said. A prop that stopped
    // updating and one whose stream has said nothing since the screen
    // was built are the same picture without them.
    const width = new BehaviorSubject(60);
    const labelled = new BehaviorSubject(40) as BehaviorSubject<number> & { label: string };
    labelled.label = 'card.height';
    const mounted = mountRuntime(Column({}, Box({ width, height: labelled })));
    mounted.frame();
    width.next(80);
    mounted.frame();

    const report = mounted.runtime.inspectNode(mounted.runtime.debugRoot().firstChild!);
    const stream = report.props.find(prop => prop.name === 'width')?.stream;

    expect(stream).toMatchObject({ kind: 'observable', value: '80', emissions: 2, connected: true });
    // An epoch stamp, so a panel a thread away can subtract its own
    // clock from it.
    expect(stream?.emittedAt).toBeGreaterThan(Date.now() - 60_000);
    // A labelled cell says where the value comes from by name.
    expect(report.props.find(prop => prop.name === 'height')?.stream).toMatchObject({
      source: 'card.height',
      kind: 'cell'
    });
  });

  it('counts the subscriptions a node holds, so the panel can add them up per component', () => {
    const width = new BehaviorSubject(60);
    const mounted = mountRuntime(Column({}, Box({ width, height: 40, onClick: () => {} })));
    mounted.frame();

    const tree = mounted.runtime.snapshotTree();

    // One bound property and one listener on the box.
    expect(tree.root.children[0]?.subscriptions).toBe(2);
    expect(tree.subscriptions).toBeGreaterThanOrEqual(2);
  });

  it('lists the modifiers attached to the node', () => {
    const mounted = mountRuntime(Column({}, Box({ width: 10, height: 10, modifiers: [hoverable()] })));
    mounted.frame();

    expect(mounted.runtime.inspectNode(mounted.runtime.debugRoot().firstChild!).modifiers).toEqual(['interactive']);
  });

  it('reports what the node draws while hovered and pressed, and nothing for one that changes nothing', () => {
    const press = interactive({
      hover: true,
      press: true,
      hovered: { opacity: 0.9 },
      pressed: { opacity: 0.75, scale: 0.97 }
    });
    const mounted = mountRuntime(
      Column(
        {},
        Box({ width: 10, height: 10, modifiers: [press] }),
        Box({ width: 10, height: 10, modifiers: [hoverable()] })
      )
    );
    mounted.frame();
    const [styled, plain] = [
      mounted.runtime.debugRoot().firstChild!,
      mounted.runtime.debugRoot().firstChild!.nextSibling!
    ];

    expect(mounted.runtime.inspectNode(styled).interaction).toEqual({
      hovered: { opacity: 0.9 },
      pressed: { opacity: 0.75, scale: 0.97 }
    });
    expect(mounted.runtime.inspectNode(plain).interaction).toBeUndefined();
  });

  it('says how its motion modifiers move it, as written, for a handoff to write keyframes from', () => {
    // A handoff wrote only a node's transitions: an entrance, a list
    // row's layout animation and a shared element were lost, because the
    // report named the modifiers and dropped what they were given.
    const state = new BehaviorSubject<null>(null);
    const mounted = mountRuntime(
      Column(
        {},
        Box({
          width: 10,
          height: 10,
          modifiers: [motion({ initial: [fade, slideUp(12)], duration: 'normal', easing: 'decelerate', delay: 120 })]
        }),
        Box({ width: 10, height: 10, modifiers: [motion({ state, spring: 'snappy', initial: scaleFrom(0.9) })] }),
        Box({
          width: 10,
          height: 10,
          modifiers: [animateLayout({ duration: 200, easing: cubicBezier(0.2, 0, 0, 1) })]
        }),
        Box({ width: 10, height: 10, modifiers: [sharedElement({ name: 'cover', duration: 'slow' })] }),
        Box({ width: 10, height: 10 })
      )
    );
    mounted.frame();
    const [entrance, sprung, layout, shared, still] = collect(mounted.runtime.debugRoot().firstChild!);

    expect(mounted.runtime.inspectNode(entrance!).motion).toEqual([
      { kind: 'motion', initial: { opacity: 0, y: 12 }, duration: 'normal', easing: 'decelerate', delay: 120 }
    ]);
    expect(mounted.runtime.inspectNode(sprung!).motion).toEqual([
      { kind: 'motion', initial: { scaleX: 0.9, scaleY: 0.9 }, state: 'bound', spring: 'snappy' }
    ]);
    expect(mounted.runtime.inspectNode(layout!).motion).toEqual([
      { kind: 'animateLayout', duration: 200, easing: 'cubic-bezier(0.2, 0, 0, 1)' }
    ]);
    expect(mounted.runtime.inspectNode(shared!).motion).toEqual([
      { kind: 'sharedElement', name: 'cover', duration: 'slow' }
    ]);
    expect(mounted.runtime.inspectNode(still!).motion).toBeUndefined();
  });

  it("says an item's turn in a staggered list as written, the design's names kept", () => {
    const mounted = mountRuntime(
      Column(
        {},
        Box({
          width: 10,
          height: 10,
          modifiers: [motion({ initial: fade, delay: stagger(2, { each: 'fast', start: 'normal', limit: 5 }) })]
        }),
        Box({ width: 10, height: 10, modifiers: [motion({ initial: fade, delay: 'slow' })] })
      )
    );
    mounted.frame();
    const [staggered, named] = collect(mounted.runtime.debugRoot().firstChild!);
    expect(mounted.runtime.inspectNode(staggered!).motion).toEqual([
      { kind: 'motion', initial: { opacity: 0 }, stagger: { index: 2, each: 'fast', start: 'normal', limit: 5 } }
    ]);
    expect(mounted.runtime.inspectNode(named!).motion).toEqual([
      { kind: 'motion', initial: { opacity: 0 }, delay: 'slow' }
    ]);
  });

  it('says a motion through several stops stop by stop, each with the channels it names', () => {
    const mounted = mountRuntime(
      Column(
        {},
        Box({
          width: 10,
          height: 10,
          modifiers: [
            motion({
              state: keyframes(
                [
                  { at: 0, scale: 1, easing: 'decelerate' },
                  { at: 0.4, scale: 1.15, opacity: 1 },
                  { at: 1, scale: 1 }
                ],
                { repeat: true }
              ),
              duration: 'slow'
            })
          ]
        })
      )
    );
    mounted.frame();
    const [pulse] = collect(mounted.runtime.debugRoot().firstChild!);
    expect(mounted.runtime.inspectNode(pulse!).motion).toEqual([
      {
        kind: 'motion',
        keyframes: [
          { at: 0, scaleX: 1, scaleY: 1, easing: 'decelerate' },
          { at: 0.4, scaleX: 1.15, scaleY: 1.15, opacity: 1 },
          { at: 1, scaleX: 1, scaleY: 1 }
        ],
        repeat: true,
        duration: 'slow'
      }
    ]);
  });

  it('says the keyframes a bound state is playing, and stops saying them once it is given a plain state', () => {
    const pulsing = new BehaviorSubject(true);
    const pulse = keyframes([
      { at: 0.4, scale: 1.2 },
      { at: 1, scale: 1 }
    ]);
    const mounted = mountRuntime(
      Column(
        {},
        Box({
          width: 10,
          height: 10,
          modifiers: [motion({ state: pulsing.pipe(map(on => (on ? pulse : null))), duration: 'slow' })]
        })
      )
    );
    mounted.frame();
    const [node] = collect(mounted.runtime.debugRoot().firstChild!);
    expect(mounted.runtime.inspectNode(node!).motion).toEqual([
      {
        kind: 'motion',
        state: 'bound',
        keyframes: [
          { at: 0.4, scaleX: 1.2, scaleY: 1.2 },
          { at: 1, scaleX: 1, scaleY: 1 }
        ],
        duration: 'slow'
      }
    ]);
    pulsing.next(false);
    mounted.frame();
    expect(mounted.runtime.inspectNode(node!).motion).toEqual([{ kind: 'motion', state: 'bound', duration: 'slow' }]);
  });

  it('says how a swipe sends it off, for a handoff to note the gesture', () => {
    const mounted = mountRuntime(
      Column(
        {},
        Box({
          width: 10,
          height: 10,
          modifiers: [swipeToDismiss({ direction: 'right', fade: true, velocity: 800, onDismiss: () => undefined })]
        })
      )
    );
    mounted.frame();
    const [swiped] = collect(mounted.runtime.debugRoot().firstChild!);
    expect(mounted.runtime.inspectNode(swiped!).motion).toEqual([
      { kind: 'swipeToDismiss', direction: 'right', velocity: 800, fade: true }
    ]);
  });

  it('says where what Presence shows goes when it leaves, which its motion holds only once it is leaving', () => {
    const mounted = mountRuntime(
      Column(
        { width: 200, height: 200 },
        createComponent(Presence, {
          enter: [fade, slideUp(8)],
          exit: fade,
          timing: { duration: 'normal' },
          children: Text({ key: 'a', text: 'Saved' })
        })
      )
    );
    mounted.frame();
    let layer: UiNode | undefined;
    const walk = (node: UiNode) => {
      if (layer === undefined && mounted.runtime.inspectNode(node).motion !== undefined) layer = node;
      for (let child = node.firstChild; child !== null; child = child.nextSibling) walk(child);
    };
    walk(mounted.runtime.debugRoot());
    expect(mounted.runtime.inspectNode(layer!).motion).toEqual([
      { kind: 'motion', initial: { opacity: 0, y: 8 }, exit: { opacity: 0 }, duration: 'normal' }
    ]);
  });

  it("says a row AnimatedList shows moves with the layout and leaves in its slot by the list's exit", () => {
    const mounted = mountRuntime(
      Column(
        { width: 200, height: 200 },
        createComponent(AnimatedList, {
          enter: fade,
          exit: [fade, slideUp(8)],
          timing: { duration: 'fast', delay: stagger(0, { each: 'fast' }) },
          children: [Text({ key: 'a', text: 'Row' })]
        })
      )
    );
    mounted.frame();
    const reports: unknown[] = [];
    const walk = (node: UiNode): void => {
      const motion = mounted.runtime.inspectNode(node).motion;
      if (motion !== undefined) reports.push(...motion);
      for (let child = node.firstChild; child !== null; child = child.nextSibling) walk(child);
    };
    walk(mounted.runtime.debugRoot());
    expect(reports).toEqual([
      { kind: 'animateLayout' },
      {
        kind: 'motion',
        initial: { opacity: 0 },
        exit: { opacity: 0, y: 8 },
        duration: 'fast',
        stagger: { index: 0, each: 'fast' }
      }
    ]);
  });

  it("gives Presence's exit to its layer only, not to a motion of its own inside what it shows", () => {
    let inner: UiNode | undefined;
    const mounted = mountRuntime(
      Column(
        { width: 200, height: 200 },
        createComponent(Presence, {
          exit: fade,
          children: Column(
            { key: 'a' },
            Box({ width: 10, height: 10, modifiers: [motion({ initial: scaleFrom(0.9) })] })
          )
        })
      )
    );
    mounted.frame();
    const walk = (node: UiNode) => {
      const motion = mounted.runtime.inspectNode(node).motion;
      if (motion?.[0]?.initial?.scaleX === 0.9) inner = node;
      for (let child = node.firstChild; child !== null; child = child.nextSibling) walk(child);
    };
    walk(mounted.runtime.debugRoot());
    expect(mounted.runtime.inspectNode(inner!).motion).toEqual([
      { kind: 'motion', initial: { scaleX: 0.9, scaleY: 0.9 } }
    ]);
  });

  it('reports what the node inherits and who provided it', () => {
    const mounted = mountRuntime(Column({ theme: darkTheme }, Box({ width: 10, height: 10 })));
    mounted.frame();
    const root = mounted.runtime.debugRoot();

    const inherited = mounted.runtime.inspectNode(root.firstChild!).environment.find(entry => entry.key === 'theme');
    const provider = mounted.runtime.inspectNode(root).environment.find(entry => entry.key === 'theme');

    expect(inherited?.provided).toBe(false);
    expect(provider?.provided).toBe(true);
  });

  it('carries the semantics record when the node has one', () => {
    const mounted = mountRuntime(Column({}, Button({ label: 'Save', text: 'Save' })));
    mounted.frame();

    const report = mounted.runtime.inspectNode(mounted.runtime.debugRoot().firstChild!);

    expect(report.semantics).toMatchObject({ role: 'button', label: 'Save' });
  });

  it('builds the semantics tree only when the semantics are read, not for every report', () => {
    const mounted = mountRuntime(Column({}, Button({ label: 'Save', text: 'Save' })));
    mounted.frame();
    const runtime = mounted.runtime as unknown as { semanticsTree(): unknown };
    const built = runtime.semanticsTree;
    let builds = 0;
    runtime.semanticsTree = function (this: unknown) {
      builds++;
      return built.call(this);
    };

    const report = mounted.runtime.inspectNode(mounted.runtime.debugRoot().firstChild!);
    expect(report.box.width).toBeGreaterThan(0);
    expect(builds).toBe(0);

    expect(report.semantics).toMatchObject({ role: 'button', label: 'Save' });
    expect(report.semantics).toMatchObject({ role: 'button' });
    expect(builds).toBe(1);
  });

  it('prints the props and the environment, and hit-tests beneath, only when they are read', () => {
    const mounted = mountRuntime(Column({ theme: darkTheme }, Box({ width: 10, height: 10 })));
    mounted.frame();
    const runtime = mounted.runtime as unknown as Record<
      'propsOf' | 'environmentOf' | 'beneathAtPointer',
      (...args: unknown[]) => unknown
    >;
    const calls = { propsOf: 0, environmentOf: 0, beneathAtPointer: 0 };
    for (const name of Object.keys(calls) as (keyof typeof calls)[]) {
      const original = runtime[name]!;
      runtime[name] = function (this: unknown, ...args: unknown[]) {
        calls[name]++;
        return original.apply(this, args);
      };
    }

    const report = mounted.runtime.inspectNode(mounted.runtime.debugRoot().firstChild!);
    expect(report.box.width).toBe(10);
    expect(calls).toEqual({ propsOf: 0, environmentOf: 0, beneathAtPointer: 0 });

    expect(report.environment.find(entry => entry.key === 'theme')?.provided).toBe(false);
    expect(report.environment).toBe(report.environment);
    expect(report.props.map(prop => prop.name)).toContain('width');
    expect(report.beneath).toEqual([]);
    expect(calls).toEqual({ propsOf: 1, environmentOf: 1, beneathAtPointer: 1 });
  });

  it('says what was beneath the pointer where it was when the node was inspected', () => {
    const mounted = mountRuntime(
      Box(
        { width: 300, height: 300, position: 'relative' },
        Button({ position: 'absolute', left: 10, top: 10, width: 40, height: 40, onClick: () => {} }),
        Column({ position: 'relative', width: 300, height: 300 }, Text({ text: 'content' }))
      )
    );
    mounted.frame();
    const root = mounted.runtime.debugRoot();
    mounted.runtime.input.pointer.pointerMove(20, 20, 0, noKeyModifiers());

    const report = mounted.runtime.inspectNode(root.lastChild!);
    mounted.runtime.input.pointer.pointerMove(250, 250, 0, noKeyModifiers());

    expect(report.beneath.map(under => under.id)).toEqual([root.firstChild!.id, root.id]);
  });

  it('crosses a thread boundary: everything in it survives a structured clone', () => {
    const mounted = mountRuntime(
      Column({ theme: darkTheme }, Box({ width: 10, height: 10, modifiers: [hoverable()] }))
    );
    mounted.frame();

    const report = mounted.runtime.inspectNode(mounted.runtime.debugRoot().firstChild!);

    // The whole reason the report is strings: `structuredClone` is what
    // `postMessage` does, and it throws on a function, a class instance
    // or an Observable.
    expect(structuredClone(report)).toEqual(report);
  });
});

describe('the inspect listener', () => {
  it('says what a node listens for, and what it covers at the pointer', () => {
    // The dead click: an absolutely positioned button, then a positioned
    // column that paints over it and takes the press.
    let button: UiElement | undefined;
    const mounted = mountRuntime(
      Box(
        { width: 300, height: 300, position: 'relative' },
        (button = Button({ position: 'absolute', left: 10, top: 10, width: 40, height: 40, onClick: () => {} })),
        Column({ position: 'relative', width: 300, height: 300 }, Text({ text: 'content' }))
      )
    );
    void button;
    mounted.frame();
    const root = mounted.runtime.debugRoot();
    const column = root.lastChild!;
    const pressed = root.firstChild!;

    mounted.runtime.input.pointer.pointerMove(20, 20, 0, noKeyModifiers());
    expect(mounted.runtime.input.pointer.hoveredNode).toBe(column);

    const report = mounted.runtime.inspectNode(column);
    expect(report.listens).toEqual([]);
    expect(report.beneath.map(under => under.id)).toEqual([pressed.id, root.id]);
    // A button listens for its own click and for the pointer states its
    // default interaction paints.
    expect(report.beneath[0]?.type).toBe('button');
    expect(report.beneath[0]?.listens).toContain('click');

    // The button itself covers only the root, and says it listens.
    const own = mounted.runtime.inspectNode(pressed);
    expect(own.listens).toContain('click');
    expect(own.beneath.map(under => under.id)).toEqual([root.id]);

    // Away from the pointer there is nothing to report beneath.
    mounted.runtime.input.pointer.pointerMove(250, 250, 0, noKeyModifiers());
    expect(mounted.runtime.inspectNode(pressed).beneath).toEqual([]);
    expect(formatNodeReport(mounted.runtime.inspectNode(column))).toContain('beneath, at the pointer:');
  });

  it('reports the hovered node while the inspector is on', () => {
    const seen: (string | null)[] = [];
    const mounted = mountRuntime(Column({ padding: 10 }, Box({ width: 120, height: 40 })), {
      onCreate: runtime => runtime.onInspect(report => seen.push(report?.id ?? null))
    });
    mounted.frame();
    mounted.runtime.setInspectorEnabled(true);
    mounted.runtime.input.pointer.pointerMove(40, 20, 0, noKeyModifiers());
    mounted.frame();

    expect(seen.at(-1)).toBe(mounted.runtime.debugRoot().firstChild!.id);
  });
});

describe('printPropValue', () => {
  it('prints the values a canvas UI actually holds', () => {
    expect(printPropValue(new Set(['hovered', 'pressed']))).toBe('Set { hovered, pressed }');
    expect(printPropValue(() => {})).toContain('ƒ');
    expect(printPropValue([1, 'two'])).toBe('[1, two]');
    expect(printPropValue({ x: 1 })).toBe('{"x":1}');
    expect(printPropValue(undefined)).toBe('undefined');
    expect(printPropValue(null)).toBe('null');
  });

  it('survives a value that cannot be stringified', () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;

    expect(() => printPropValue(cyclic)).not.toThrow();
  });
});

describe('formatNodeReport', () => {
  it('prints a report for a console or a failure message', () => {
    const mounted = mountRuntime(Column({}, createComponent(InspectedCard)));
    mounted.frame();
    const card = mounted.runtime.debugRoot().firstChild!.firstChild!;

    const printed = formatNodeReport(mounted.runtime.inspectNode(card));

    expect(printed).toContain('rendered by inspected-card');
    expect(printed).toContain('props:');
    expect(printed).toContain('width = 120');
  });
});

/** A node and the siblings after it. */
function collect(first: ReturnType<ReturnType<typeof mountRuntime>['runtime']['debugRoot']>): (typeof first)[] {
  const nodes: (typeof first)[] = [];
  for (let at: typeof first | null = first; at !== null; at = at.nextSibling) nodes.push(at);
  return nodes;
}

/**
 * A design tool's agent took pictures of a live frame only of the whole
 * window, through the agent's own screenshot tool; a tool of the app's
 * could not take one at all. The inspection service now captures a
 * node, at its box where it is seen.
 */
describe('capturing a node', () => {
  it('captures the window at the box the node is seen in', async () => {
    const mounted = mountRuntime(
      Box({ width: 400, height: 400, padding: 20 }, Box({ padding: 10 }, Box({ width: 200, height: 100 })))
    );
    mounted.frame();
    const shot = { png: new Uint8Array([1]), x: 0, y: 0, width: 0, height: 0, scale: 1 };
    const capture = vi.spyOn(mounted.runtime, 'capture').mockResolvedValue(shot);
    const inspection = mounted.runtime.services.get(InspectionService);
    const inner = mounted.runtime.debugRoot().firstChild!.firstChild!;
    expect(await inspection.capture(inner, 2)).toBe(shot);
    const seen = inspection.screenBox(inner);
    expect(capture).toHaveBeenCalledWith({ x: seen.x, y: seen.y, width: seen.width, height: seen.height }, 2);
    expect(seen).toMatchObject({ x: 30, y: 30, width: 200, height: 100 });
  });

  it('cuts a node scaled on itself at its drawn size, not its laid-out size', async () => {
    // A design tool's player scales its frame to fit on the frame's own node.
    const mounted = mountRuntime(
      Box(
        { width: 400, height: 400 },
        Box({ width: 200, height: 100, transform: transform({ scaleX: 0.5, scaleY: 0.5 }) })
      )
    );
    mounted.frame();
    const capture = vi.spyOn(mounted.runtime, 'capture').mockResolvedValue('stub');
    const scaled = mounted.runtime.debugRoot().firstChild!;
    await mounted.runtime.services.get(InspectionService).capture(scaled);
    const [box] = capture.mock.calls[0]!;
    expect(box).toMatchObject({ width: 100, height: 50 });
  });

  it('says why when the canvas cannot be read back, or there is no runtime', async () => {
    const mounted = mountRuntime(Box({ width: 200, height: 200 }, Box({ width: 50, height: 50 })));
    mounted.frame();
    const inspection = mounted.runtime.services.get(InspectionService);
    const node = mounted.runtime.debugRoot().firstChild!;
    expect(await inspection.capture(node)).toBe('This canvas cannot be read back.');
    expect(await new InspectionService().capture(node)).toContain('before the runtime');
  });
});
