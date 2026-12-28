import { describe, expect, it, vi } from 'vitest';
import { BehaviorSubject, map } from 'rxjs';

import {
  Box,
  Button,
  Column,
  ScrollView,
  DirtyFlags,
  Text,
  type UiNode,
  type UiTextInput,
  type UiSemanticsPatch,
  type UiSemanticsUpdate
} from 'gesso-core';
import { buildSemanticsTree, type UiGraph } from 'gesso-core/internal';
import { noKeyModifiers } from 'gesso-core';
import { mountRuntime, type MountedRuntime } from './RuntimeTestUtils';

/**
 * How much of the tree a change in meaning costs.
 *
 * `text` marks a node semantics-dirty, so every bound label used to
 * rebuild the whole semantics tree and diff two maps — 2 ms on a five
 * thousand node tree, on any frame a clock ticked, against 0.03 ms for
 * the layout of the same change. The phase now walks only from the
 * nearest record holder above whatever changed, or from the root where
 * there is none, and inside that only down to what changed.
 *
 * The scoped path is deliberately not observable in the patches: the
 * ones it emits are the ones a rebuild would emit, which is the whole
 * point. What *is* observable is that it leaves untouched records
 * alone — a full rebuild allocates a new object for every record, so
 * an unrelated record keeping its identity means the tree was not
 * rebuilt. That is the assertion that fails if the scoping is ever
 * quietly lost.
 *
 * Correctness is asserted separately and more strongly: after every
 * change the tree the runtime holds is compared against a fresh full
 * build of the same graph, so a scoped update that disagreed with a
 * rebuild fails here whatever its patches said.
 */
describe('what a change in meaning walks', () => {
  /** Fails unless the tree the runtime holds is the one a full walk gives. */
  function agreesWithAFullBuild(mounted: MountedRuntime): void {
    const held = mounted.runtime.semanticsTree();
    const fresh = buildSemanticsTree(mounted.runtime.layoutRoot());
    expect([...held.keys()]).toEqual([...fresh.keys()]);
    for (const [id, record] of fresh) {
      expect(held.get(id), `record ${id}`).toEqual(record);
    }
  }

  it('leaves records it did not change alone, object for object', () => {
    const title = new BehaviorSubject('First');
    const mounted = mountRuntime(Column(Text({ text: title }), Text({ text: 'Second' }), Button({ text: 'Go' })), {
      onCreate: runtime => runtime.onSemantics(() => {})
    });
    mounted.frame(0);

    const untouchedBefore = [...mounted.runtime.semanticsTree().values()].find(record => record.label === 'Second');
    expect(untouchedBefore).toBeDefined();

    const before = mounted.runtime.semanticsTree();
    title.next('Changed');
    mounted.frame();

    const after = mounted.runtime.semanticsTree();
    // And the tree in order, which nothing but the title changed.
    expect(after).toBe(before);
    const untouchedAfter = [...after.values()].find(record => record.label === 'Second');
    // The same object, not merely an equal one: a rebuild would have
    // made a new one for every node in the tree.
    expect(untouchedAfter).toBe(untouchedBefore);
    expect([...after.values()].some(record => record.label === 'Changed')).toBe(true);
    agreesWithAFullBuild(mounted);
  });

  it('renames a button from the text inside it, which has no record of its own', () => {
    const label = new BehaviorSubject('Save');
    const patches: UiSemanticsPatch[][] = [];
    const mounted = mountRuntime(Column(Button({}, Text({ text: label })), Text({ text: 'Aside' })), {
      onCreate: runtime => runtime.onSemantics(update => patches.push([...update.patches]))
    });
    mounted.frame(0);

    label.next('Saved');
    mounted.frame();

    // The dirty node is the Text, which the button claimed as its name,
    // so the record that has to change belongs to an ancestor of it.
    const last = patches[patches.length - 1]!;
    expect(last.map(patch => patch.op)).toEqual(['update']);
    const updated = last[0]!;
    expect(updated.op === 'update' && updated.node.label).toBe('Saved');
    expect(updated.op === 'update' && updated.node.role).toBe('button');
    agreesWithAFullBuild(mounted);
  });

  it('agrees with a full build when the tree gains and loses children', () => {
    const rows = new BehaviorSubject([0, 1, 2]);
    const mounted = mountRuntime(
      Column(
        { role: 'list', label: 'Notes' },
        rows.pipe(map(all => all.map(row => Box({ key: String(row), role: 'listitem', label: `Row ${row}` }))))
      ),
      { onCreate: runtime => runtime.onSemantics(() => {}) }
    );
    mounted.frame(0);
    agreesWithAFullBuild(mounted);

    // Removing the middle row renumbers the one after it.
    rows.next([0, 2]);
    mounted.frame();
    agreesWithAFullBuild(mounted);
    expect([...mounted.runtime.semanticsTree().values()].map(record => record.label)).toEqual([
      'Notes',
      'Row 0',
      'Row 2'
    ]);

    rows.next([0, 1, 2, 3]);
    mounted.frame();
    agreesWithAFullBuild(mounted);
  });

  /**
   * The ids of the nodes described in the frame after `act`, of those
   * mounted before it. Describing one is what costs: it is asked for
   * twenty properties, this one among them, and its name is gathered.
   */
  function describedDuring(mounted: MountedRuntime, act: () => void, property = 'description'): string[] {
    const asked = new Set<string>();
    const spies: { mockRestore(): void }[] = [];
    const visit = (node: UiNode): void => {
      const get = node.properties.get.bind(node.properties);
      spies.push(
        vi.spyOn(node.properties, 'get').mockImplementation(name => {
          if (name === property) {
            asked.add(node.id);
          }
          return get(name);
        })
      );
      for (let child = node.firstChild; child !== null; child = child.nextSibling) {
        visit(child);
      }
    };
    visit(mounted.runtime.layoutRoot());
    act();
    mounted.frame();
    spies.forEach(spy => spy.mockRestore());
    return [...asked];
  }

  it('describes a new row alone where nothing above it has a record', () => {
    // A page whose columns have no role: its records are the top level,
    // and a row added to it used to describe every one of them again.
    const rows = new BehaviorSubject<readonly string[]>(['first']);
    const mounted = mountRuntime(
      Column(
        Column(rows.pipe(map(all => all.map(row => Column({ key: row }, Text({ text: row })))))),
        ...Array.from({ length: 50 }, (_, i) =>
          Column({}, Column({}, Text({ text: `Line ${i}` })), Button({ text: `Open ${i}` }))
        )
      ),
      { onCreate: runtime => runtime.onSemantics(() => {}) }
    );
    mounted.frame(0);
    expect(mounted.runtime.semanticsTree().size).toBe(101);

    expect(describedDuring(mounted, () => rows.next(['new', 'first']))).toEqual([]);
    agreesWithAFullBuild(mounted);
    expect(describedDuring(mounted, () => rows.next(['first']))).toEqual([]);
    agreesWithAFullBuild(mounted);
  });

  it('describes nothing else when a record goes, whatever takes it', () => {
    const visible = new BehaviorSubject(true);
    const inert = new BehaviorSubject(false);
    const text = new BehaviorSubject('Saved');
    const role = new BehaviorSubject<'group' | undefined>('group');
    const mounted = mountRuntime(
      Column(
        Box({ role: 'alert', label: 'Hidden', visible }),
        Box({ role: 'alert', label: 'Out of reach', inert }),
        Text({ text }),
        Column({ role }, Text({ text: 'Inside' })),
        ...Array.from({ length: 20 }, (_, i) => Text({ text: `Line ${i}` }))
      ),
      { onCreate: runtime => runtime.onSemantics(() => {}) }
    );
    mounted.frame(0);
    for (const act of [() => visible.next(false), () => inert.next(true), () => text.next('')]) {
      expect(describedDuring(mounted, act)).toEqual([]);
      agreesWithAFullBuild(mounted);
    }
    const asked = describedDuring(mounted, () => role.next(undefined));
    const inside = [...mounted.runtime.semanticsTree().values()].find(record => record.label === 'Inside')!;
    expect(asked).toEqual([inside.id]);
    agreesWithAFullBuild(mounted);
  });

  it('looks at a text that changed and at none beside it', () => {
    const clock = new BehaviorSubject('12:00');
    const mounted = mountRuntime(
      Column(Text({ text: clock }), ...Array.from({ length: 20 }, (_, i) => Text({ text: `Line ${i}` }))),
      { onCreate: runtime => runtime.onSemantics(() => {}) }
    );
    mounted.frame(0);
    const [first] = mounted.runtime.semanticsTree().keys();
    const asked = describedDuring(mounted, () => clock.next('12:01'), 'inert');
    expect(asked.filter(id => mounted.runtime.semanticsTree().has(id))).toEqual([first]);
    agreesWithAFullBuild(mounted);
  });

  it('leaves out a node marked after it left the tree', () => {
    const rows = new BehaviorSubject<readonly string[]>(['a', 'b']);
    let a: UiNode | null = null;
    const patches: UiSemanticsPatch[][] = [];
    const mounted = mountRuntime(
      Column(
        { role: 'list', label: 'Rows' },
        rows.pipe(
          map(all =>
            all.map(row => Text({ key: row, text: row, ref: node => void (row === 'a' && node && (a = node)) }))
          )
        )
      ),
      { onCreate: runtime => runtime.onSemantics(update => patches.push([...update.patches])) }
    );
    mounted.frame(0);
    rows.next(['b']);
    (mounted.runtime as unknown as { graph: UiGraph }).graph.markDirty(a!, DirtyFlags.Semantics);
    mounted.frame();
    expect(patches.at(-1)).toEqual([{ op: 'remove', id: a!.id }]);
    agreesWithAFullBuild(mounted);
  });

  it('passes a change down through a text that names its item', () => {
    // The button is a record of its own, under a box whose text is the
    // item's name.
    const disabled = new BehaviorSubject(false);
    const mounted = mountRuntime(
      Column(
        Box({ role: 'listitem', disabled }, Column({}, Text({ text: 'Notes' }), Column({}, Button({ text: 'Delete' }))))
      ),
      { onCreate: runtime => runtime.onSemantics(() => {}) }
    );
    mounted.frame(0);
    for (const value of [true, false]) {
      disabled.next(value);
      mounted.frame();
      agreesWithAFullBuild(mounted);
    }
  });

  it('finds what came while its place was hidden, or belonged to a name or a role that hides it', () => {
    const buttons = (keys: BehaviorSubject<readonly string[]>) =>
      Column({}, keys.pipe(map(all => all.map(key => Button({ key, text: key })))));
    const text = new BehaviorSubject('');
    const beside = new BehaviorSubject<readonly string[]>(['one']);
    const role = new BehaviorSubject<'group' | 'option'>('group');
    const under = new BehaviorSubject<readonly string[]>([]);
    const visible = new BehaviorSubject(true);
    const hidden = new BehaviorSubject<readonly string[]>([]);
    const mounted = mountRuntime(
      Column(
        Box({ role: 'listitem' }, Column({}, Text({ text }), buttons(beside))),
        Box({ role, label: 'Choice' }, buttons(under)),
        Box({ role: 'group', label: 'Panel', visible }, buttons(hidden))
      ),
      { onCreate: runtime => runtime.onSemantics(() => {}) }
    );
    mounted.frame(0);
    const steps = [
      () => text.next('Notes'),
      () => beside.next(['one', 'two']),
      () => text.next(''),
      () => role.next('option'),
      () => under.next(['three']),
      () => role.next('group'),
      () => visible.next(false),
      () => hidden.next(['four']),
      () => visible.next(true)
    ];
    for (const step of steps) {
      step();
      mounted.frame();
      agreesWithAFullBuild(mounted);
    }
  });

  it('describes again what is in a node that began to keep its own text', () => {
    // `textInput` marks nothing by itself, so it shows with the next
    // change to the node.
    const textInput = new BehaviorSubject<UiTextInput | undefined>(undefined);
    const valueNow = new BehaviorSubject(1);
    const mounted = mountRuntime(
      Column(Box({ role: 'group', textInput, valueNow }, Column({ label: 'Lines' }, Text({ text: 'let x = 1;' })))),
      { onCreate: runtime => runtime.onSemantics(() => {}) }
    );
    mounted.frame(0);
    for (const input of [(() => null) as unknown as UiTextInput, undefined]) {
      textInput.next(input);
      valueNow.next(valueNow.value + 1);
      mounted.frame();
      agreesWithAFullBuild(mounted);
    }
  });

  it('describes what changed alone, however many places it changed in', () => {
    const labels = Array.from({ length: 60 }, (_, i) => new BehaviorSubject(`Line ${i}`));
    const mounted = mountRuntime(
      Column(
        ...labels.map(text => Text({ text })),
        ...Array.from({ length: 60 }, (_, i) => Text({ text: `Still ${i}` }))
      ),
      { onCreate: runtime => runtime.onSemantics(() => {}) }
    );
    mounted.frame(0);
    expect(describedDuring(mounted, () => labels.forEach((label, i) => label.next(`Now ${i}`)))).toHaveLength(60);
    agreesWithAFullBuild(mounted);
  });

  it('describes a grid and not its cells when another cell is active', () => {
    const cells: UiNode[] = [];
    const active = new BehaviorSubject<UiNode | null>(null);
    const label = new BehaviorSubject('Sheet');
    const disabled = new BehaviorSubject(false);
    const mounted = mountRuntime(
      Box(
        { role: 'grid', label, activeDescendant: active, disabled },
        ...Array.from({ length: 10 }, (_, row) =>
          Box(
            { role: 'row' },
            ...Array.from({ length: 10 }, (_, column) =>
              Box({
                role: 'gridcell',
                label: `${row}, ${column}`,
                ref: (node: UiNode | null) => void (node !== null && cells.push(node))
              })
            )
          )
        )
      ),
      { onCreate: runtime => runtime.onSemantics(() => {}) }
    );
    mounted.frame(0);
    const grid = [...mounted.runtime.semanticsTree().values()].find(record => record.role === 'grid')!;

    expect(describedDuring(mounted, () => active.next(cells[42]!))).toEqual([grid.id]);
    expect(mounted.runtime.semanticsTree().get(grid.id)!.activeDescendant).toBe(cells[42]!.id);
    agreesWithAFullBuild(mounted);

    expect(describedDuring(mounted, () => label.next('Ledger'))).toEqual([grid.id]);
    agreesWithAFullBuild(mounted);
    // Every cell in a disabled grid says that it is.
    expect(describedDuring(mounted, () => disabled.next(true))).toHaveLength(111);
    agreesWithAFullBuild(mounted);
  });

  it('agrees with a full build across a run of unrelated changes', () => {
    const a = new BehaviorSubject('a1');
    const b = new BehaviorSubject('b1');
    const states = new BehaviorSubject<readonly ('checked' | 'required')[]>(['required']);
    const disabled = new BehaviorSubject(false);
    const mounted = mountRuntime(
      Column(
        Box({ role: 'group', label: 'Controls', disabled }, Button({}, Text({ text: a })), Text({ text: b })),
        Box({ role: 'checkbox', label: 'Wrap', states })
      ),
      { onCreate: runtime => runtime.onSemantics(() => {}) }
    );
    mounted.frame(0);
    agreesWithAFullBuild(mounted);

    const steps: (() => void)[] = [
      () => a.next('a2'),
      () => b.next('b2'),
      () => states.next(['required', 'checked']),
      // A disabled ancestor: every record beneath it picks the flag up,
      // and none of them is itself dirty.
      () => disabled.next(true),
      () => a.next('a3'),
      () => disabled.next(false),
      () => b.next('b3')
    ];
    for (const step of steps) {
      step();
      mounted.frame();
      agreesWithAFullBuild(mounted);
    }
  });
});

/**
 * How many rectangles a scrolled frame hands the main thread.
 *
 * The box sweep runs on every frame that laid out, and a scroll counts
 * as one — so on a scrolled frame every box under the container has
 * moved. Each one that crosses to the shell is written as four inline
 * styles on an element, on the thread this architecture exists to keep
 * free, so the count is the cost.
 */
describe('what a scrolled frame reports to the mirror', () => {
  const ROWS = 200;
  const ROW_HEIGHT = 20;

  function longList() {
    const rows = [];
    for (let i = 0; i < ROWS; i++) {
      rows.push(Box({ height: ROW_HEIGHT }, Text({ text: `Row number ${i}` })));
    }
    // Scrolled by the render worker, whose every scrolled frame is the cost
    // measured here. A page-scrolled one's boxes are swept once it settles.
    return ScrollView({ width: 300, height: 100, pageScroll: false }, ...rows);
  }

  it('reports the rows on screen, not every row in the list', () => {
    const updates: UiSemanticsUpdate[] = [];
    const mounted = mountRuntime(longList(), {
      width: 300,
      height: 100,
      onCreate: runtime => runtime.onSemantics(update => updates.push(update))
    });
    mounted.frame(0);
    let guard = 0;
    while (mounted.clock.isPending && guard++ < 50) {
      mounted.frame();
    }
    // The rows, and what scrolls them.
    expect(mounted.runtime.semanticsTree().size).toBe(ROWS + 1);

    const before = updates.length;
    mounted.runtime.input.wheel.wheel(10, 10, 0, 2000, noKeyModifiers());
    guard = 0;
    while (mounted.clock.isPending && guard++ < 50) {
      mounted.frame();
    }

    const scrolled = updates.slice(before);
    const reported = scrolled.reduce((total, update) => total + update.boxes.length, 0);
    expect(reported).toBeGreaterThan(0);
    // A hundred-pixel viewport over four thousand pixels of rows. The
    // margin deliberately reports more than strictly fits, but nothing
    // like the whole list.
    expect(reported).toBeLessThan(ROWS / 2);
  });
});
