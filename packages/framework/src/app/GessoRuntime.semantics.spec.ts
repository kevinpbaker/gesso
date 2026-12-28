import { describe, expect, it } from 'vitest';
import { BehaviorSubject, map } from 'rxjs';

import {
  Box,
  Button,
  ScrollView,
  Column,
  EditableText,
  Row,
  Text,
  type UiNode,
  type UiSemanticsPatch,
  type UiSemanticsRecord,
  type UiSemanticsUpdate
} from 'gesso-core';
import { buildSemanticsTree } from 'gesso-core/internal';
import { mountRuntime } from './RuntimeTestUtils';

/** The records a run of patches leaves behind, by label. */
function labels(patches: readonly UiSemanticsPatch[]): (string | undefined)[] {
  return patches.map(patch => (patch.op === 'remove' ? undefined : patch.node.label));
}

describe('GessoRuntime semantics', () => {
  it('emits the tree for a login form on the first frame', () => {
    const patches: UiSemanticsPatch[][] = [];
    const { frame } = mountRuntime(
      Column(
        Text({ text: 'Sign in' }),
        Box(
          { role: 'form', label: 'Sign in' },
          EditableText({ value: 'ada@example.com', label: 'Email' }),
          Button({ text: 'Continue' })
        )
      ),
      { onCreate: runtime => runtime.onSemantics(update => patches.push([...update.patches])) }
    );
    frame(0);

    expect(patches).toHaveLength(1);
    expect(patches[0].map(patch => patch.op)).toEqual(['add', 'add', 'add', 'add']);
    const added = patches[0].map(patch => (patch.op === 'add' ? patch.node : null));
    expect(added.map(node => node?.role)).toEqual([undefined, 'form', 'textbox', 'button']);
    expect(added.map(node => node?.label)).toEqual(['Sign in', 'Sign in', 'Email', 'Continue']);
    expect(added[2]?.valueText).toBe('ada@example.com');
    // The form is a record, so its controls hang off it rather than the root.
    expect(added[2]?.parent).toBe(added[1]?.id);
    expect(added[3]?.parent).toBe(added[1]?.id);
  });

  it('emits one update when a control changes state, and nothing else', () => {
    const states$ = new BehaviorSubject<readonly ('checked' | 'required')[]>(['required']);
    const patches: UiSemanticsPatch[][] = [];
    const { frame } = mountRuntime(
      Column(Box({ role: 'checkbox', label: 'Wrap lines', states: states$ }), Text({ text: 'Editor' })),
      { onCreate: runtime => runtime.onSemantics(update => patches.push([...update.patches])) }
    );
    frame(0);
    expect(patches).toHaveLength(1);

    states$.next(['required', 'checked']);
    frame();

    expect(patches).toHaveLength(2);
    expect(patches[1]).toHaveLength(1);
    const patch = patches[1][0];
    expect(patch.op).toBe('update');
    expect(patch.op === 'update' && patch.node.states).toEqual(['checked', 'required']);
  });

  it('removes the records of a subtree that left the tree', () => {
    const rows$ = new BehaviorSubject([0, 1, 2]);
    const patches: UiSemanticsPatch[][] = [];
    const { frame } = mountRuntime(
      Column(
        { role: 'list', label: 'Notes' },
        rows$.pipe(map(rows => rows.map(row => Box({ key: String(row), role: 'listitem', label: `Row ${row}` }))))
      ),
      { onCreate: runtime => runtime.onSemantics(update => patches.push([...update.patches])) }
    );
    frame(0);
    expect(labels(patches[0])).toEqual(['Notes', 'Row 0', 'Row 1', 'Row 2']);

    rows$.next([0, 2]);
    frame();

    // The removed row goes, and nothing else is sent: the row after it
    // moved up an index, but a mirror that removed the row already has
    // it in the right place.
    const last = patches.at(-1)!;
    expect(last).toHaveLength(1);
    expect(last[0]!.op).toBe('remove');
  });

  describe('a change in the shape of the tree', () => {
    interface Item {
      readonly key: string;
      readonly label: BehaviorSubject<string>;
      readonly visible: BehaviorSubject<boolean>;
    }
    interface Group {
      readonly key: string;
      readonly items: BehaviorSubject<readonly Item[]>;
    }

    /**
     * A document's shape: a labelled region holding transparent groups
     * (an editor's chunks) of list items, each with a button inside.
     */
    function mountGroups(groups: BehaviorSubject<readonly Group[]>) {
      const patches: UiSemanticsPatch[][] = [];
      const item = (entry: Item) =>
        Box(
          { key: entry.key, role: 'listitem', label: entry.label, visible: entry.visible },
          Button({ text: `Open ${entry.key}`, width: 40, height: 20 })
        );
      const mounted = mountRuntime(
        Column(
          { role: 'region', label: 'Document' },
          groups.pipe(
            map(list => list.map(group => Column({ key: group.key }, group.items.pipe(map(items => items.map(item))))))
          ),
          Text({ text: 'Footer' })
        ),
        { onCreate: runtime => runtime.onSemantics(update => patches.push([...update.patches])) }
      );
      const fullTree = () => buildSemanticsTree((mounted.runtime as unknown as { layoutRoot(): UiNode }).layoutRoot());
      return { ...mounted, patches, fullTree };
    }

    it('comes out exactly as a full rebuild would, in document order', () => {
      let seed = 11;
      const random = (n: number): number => {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        return seed % n;
      };
      let made = 0;
      const newItem = (): Item => ({
        key: `i${made++}`,
        label: new BehaviorSubject(`Item ${made}`),
        visible: new BehaviorSubject(true)
      });
      const newGroup = (): Group => ({
        key: `g${made++}`,
        items: new BehaviorSubject<readonly Item[]>([newItem(), newItem(), newItem()])
      });
      const groups = new BehaviorSubject<readonly Group[]>([newGroup(), newGroup(), newGroup()]);
      const { runtime, frame, patches, fullTree } = mountGroups(groups);
      frame(0);

      // A mirror, applying every patch the way `SemanticsMirror` does:
      // an element is placed before whatever sits at its index, or
      // appended. What it ends up showing has to match a full rebuild.
      const records = new Map<string, UiSemanticsRecord>();
      const children = new Map<string | null, string[]>();
      const parentOf = new Map<string, string | null>();
      const apply = (): void => {
        for (const batch of patches.splice(0)) {
          for (const patch of batch) {
            if (patch.op === 'remove') {
              const list = children.get(parentOf.get(patch.id) ?? null);
              list?.splice(list.indexOf(patch.id), 1);
              records.delete(patch.id);
              parentOf.delete(patch.id);
              continue;
            }
            const { id, parent, index } = patch.node;
            if (parentOf.has(id)) {
              const old = children.get(parentOf.get(id)!)!;
              if (parentOf.get(id) === parent && old[index] === id) {
                records.set(id, patch.node);
                continue;
              }
              old.splice(old.indexOf(id), 1);
            }
            if (!children.has(parent)) children.set(parent, []);
            const list = children.get(parent)!;
            const at = list[index];
            list.splice(at === undefined ? list.length : list.indexOf(at), 0, id);
            records.set(id, patch.node);
            parentOf.set(id, parent);
          }
        }
      };
      const shown = () => {
        const out: Record<string, unknown> = {};
        for (const [parent, list] of children) {
          if (list.length > 0) out[String(parent)] = list.map(id => ({ ...records.get(id)!, index: 0 }));
        }
        return out;
      };
      const expectedShown = (tree: ReadonlyMap<string, UiSemanticsRecord>) => {
        const out: Record<string, UiSemanticsRecord[]> = {};
        for (const record of tree.values()) (out[String(record.parent)] ??= []).push(record);
        for (const key of Object.keys(out)) {
          out[key] = out[key]!.sort((a, b) => a.index - b.index).map(record => ({ ...record, index: 0 }));
        }
        return out;
      };
      apply();

      for (let step = 0; step < 300; step++) {
        const list = [...groups.value];
        const group = list[random(list.length)]!;
        const items = [...group.items.value];
        switch (random(7)) {
          case 0:
            items.splice(random(items.length + 1), 0, newItem());
            group.items.next(items);
            break;
          case 1:
            if (items.length > 0) items.splice(random(items.length), 1);
            group.items.next(items);
            break;
          case 2:
            if (items.length > 1) items.splice(random(items.length), 0, ...items.splice(random(items.length), 1));
            group.items.next(items);
            break;
          case 3:
            items[random(items.length)]?.label.next(`Renamed ${step}`);
            break;
          case 4:
            items[random(items.length)]?.visible.next(random(2) === 0);
            break;
          case 5:
            list.splice(random(list.length + 1), 0, newGroup());
            groups.next(list);
            break;
          default:
            if (list.length > 1) list.splice(random(list.length), 1);
            groups.next(list);
        }
        frame();
        apply();
        const expected = fullTree();
        expect([...runtime.semanticsTree()]).toEqual([...expected]);
        expect(shown()).toEqual(expectedShown(expected));
      }
    });

    it('keeps what it did not touch rather than describing it again', () => {
      // A block inserted at the top of a long document used to rebuild
      // every record in it: 11 ms of an Enter in a 5,000-line editor.
      // Now a record nothing touched is carried over as it was.
      const items = (from: number) =>
        Array.from({ length: 50 }, (_, i) => ({
          key: `i${from + i}`,
          label: new BehaviorSubject(`Item ${from + i}`),
          visible: new BehaviorSubject(true)
        }));
      const groups = new BehaviorSubject<readonly Group[]>(
        Array.from({ length: 40 }, (_, g) => ({
          key: `g${g}`,
          items: new BehaviorSubject<readonly Item[]>(items(g * 50))
        }))
      );
      const { runtime, frame } = mountGroups(groups);
      frame(0);
      const tree = runtime.semanticsTree();
      const farButton = [...tree.values()].find(record => record.label === 'Open i1999')!;

      const first = groups.value[0]!;
      first.items.next([items(5000)[0]!, ...first.items.value]);
      frame();

      expect(runtime.semanticsTree().get(farButton.id)).toBe(farButton);
    });
  });

  it('sends the new indices when rows change their order', () => {
    const rows$ = new BehaviorSubject([0, 1, 2]);
    const patches: UiSemanticsPatch[][] = [];
    const { frame } = mountRuntime(
      Column(
        { role: 'list', label: 'Notes' },
        rows$.pipe(map(rows => rows.map(row => Box({ key: String(row), role: 'listitem', label: `Row ${row}` }))))
      ),
      { onCreate: runtime => runtime.onSemantics(update => patches.push([...update.patches])) }
    );
    frame(0);
    rows$.next([2, 0, 1]);
    frame();
    const moved = patches.at(-1)!.filter(patch => patch.op === 'update');
    expect(moved.map(patch => patch.op === 'update' && `${patch.node.label}@${patch.node.index}`)).toEqual([
      'Row 2@0',
      'Row 0@1',
      'Row 1@2'
    ]);
  });

  it('removes the record of a node that was hidden, and brings it back', () => {
    // An invisible subtree is left out of the tree entirely, so
    // `visible` has to mark the node dirty for semantics the way
    // leaving the tree does. Without it the mirror keeps an element
    // for a node that is no longer drawn.
    const visible$ = new BehaviorSubject(true);
    const patches: UiSemanticsPatch[][] = [];
    const { frame } = mountRuntime(Row(Box({ role: 'alert', label: 'Saved', visible: visible$ })), {
      onCreate: runtime => runtime.onSemantics(update => patches.push([...update.patches]))
    });
    frame(0);
    expect(labels(patches[0])).toEqual(['Saved']);

    visible$.next(false);
    frame();
    expect(patches).toHaveLength(2);
    expect(patches[1].map(patch => patch.op)).toEqual(['remove']);

    visible$.next(true);
    frame();
    expect(patches).toHaveLength(3);
    expect(labels(patches[2])).toEqual(['Saved']);
  });

  it('costs nothing on a frame that changed no semantics', () => {
    const color$ = new BehaviorSubject('#111111');
    const { runtime, frame, frames } = mountRuntime(
      Column(Box({ role: 'group', label: 'Panel', backgroundColor: color$ }, Text({ text: 'Inside' })))
    );
    frame(0);
    const before = runtime.semanticsTree().size;
    const framesSoFar = frames.length;

    // A colour change is paint; nothing about the tree means anything new.
    color$.next('#222222');
    frame();

    expect(frames.length).toBe(framesSoFar + 1);
    expect(frames.at(-1)?.phases.semantics).toBe(0);
    expect(runtime.semanticsTree().size).toBe(before);
  });

  it('hands a listener attached later the tree that already exists', () => {
    const { runtime, frame } = mountRuntime(Column(Button({ text: 'Save' })));
    frame(0);

    const seen: UiSemanticsPatch[] = [];
    runtime.onSemantics(update => seen.push(...update.patches));

    expect(labels(seen)).toEqual(['Save']);
  });

  describe('a bound string', () => {
    it('updates the record a screen reader reads, not only the pixels', () => {
      // The defect this exists for: `text` marked the node dirty for
      // content and layout but not for semantics, so a counter
      // repainted and the mirror went on reading the number it first
      // saw. Nothing caught it, because what a press changes in the
      // other specs is a role or a state rather than prose.
      const count = new BehaviorSubject(0);
      const patches: UiSemanticsPatch[][] = [];
      const { frame } = mountRuntime(Column(Text({ text: count.pipe(map(value => `Clicks: ${value}`)) })), {
        onCreate: runtime => runtime.onSemantics(update => patches.push([...update.patches]))
      });
      frame(0);
      expect(labels(patches[0])).toEqual(['Clicks: 0']);

      count.next(1);
      frame();

      expect(patches).toHaveLength(2);
      expect(labels(patches[1])).toEqual(['Clicks: 1']);
    });

    it('updates the name a parent takes from its child', () => {
      // A container's accessible name is built from its children's
      // text, so a change below it has to reach the record above it.
      const label = new BehaviorSubject('Save');
      const patches: UiSemanticsPatch[][] = [];
      const { frame } = mountRuntime(Column(Button({}, Text({ text: label }))), {
        onCreate: runtime => runtime.onSemantics(update => patches.push([...update.patches]))
      });
      frame(0);

      label.next('Saving');
      frame();

      const names = patches.flat().map(patch => (patch.op === 'remove' ? undefined : patch.node.label));
      expect(names).toContain('Saving');
    });

    it('costs nothing while no mirror is listening, and is current when one asks', () => {
      // The other half of the fix: `text` now marks semantics dirty on
      // every bound label, so a runtime with no mirror must not walk
      // the tree once a frame for nobody.
      const count = new BehaviorSubject(0);
      const mounted = mountRuntime(Column(Text({ text: count.pipe(map(value => `Clicks: ${value}`)) })));
      mounted.frame(0);
      count.next(7);
      mounted.frame();

      // Built on demand rather than per frame, and current when built.
      const tree = [...mounted.runtime.semanticsTree().values()];
      expect(tree.map(record => record.label)).toEqual(['Clicks: 7']);
    });

    it('hands a mirror attached later the tree as it is now', () => {
      const count = new BehaviorSubject(0);
      const patches: UiSemanticsPatch[][] = [];
      const mounted = mountRuntime(Column(Text({ text: count.pipe(map(value => `Clicks: ${value}`)) })));
      mounted.frame(0);
      count.next(3);
      mounted.frame();

      mounted.runtime.onSemantics(update => patches.push([...update.patches]));

      expect(labels(patches[0])).toEqual(['Clicks: 3']);
    });
  });

  describe('the accessibility mirror (F6b)', () => {
    it('sends every mirrored node a box, and afterwards only the ones that moved', () => {
      const gap$ = new BehaviorSubject(0);
      const updates: UiSemanticsUpdate[] = [];
      const { frame } = mountRuntime(
        Column(
          { gap: gap$ },
          Button({ text: 'Save', width: 80, height: 30 }),
          Button({ text: 'Cancel', width: 80, height: 30 })
        ),
        { onCreate: runtime => runtime.onSemantics(update => updates.push(update)) }
      );
      frame(0);

      expect(updates).toHaveLength(1);
      expect(updates[0].boxes.map(entry => entry.box.y)).toEqual([0, 30]);

      // A gap pushes the second button down and leaves the first alone,
      // so only one box is worth sending.
      gap$.next(12);
      frame();

      const moved = updates.at(-1)!;
      expect(moved.patches).toHaveLength(0);
      expect(moved.boxes).toHaveLength(1);
      expect(moved.boxes[0].box.y).toBe(42);
    });

    it('sends the box a transformed ancestor draws a node in, and follows a pan', () => {
      // A zoomable map: cards under a camera box that is panned and
      // zoomed by its transform. The mirror's element for a card was put
      // where the card's record is, which is where it would be drawn at
      // zoom 1 with no pan: an assistive technology outlining the card,
      // or touch exploration finding it, was somewhere else entirely.
      const camera$ = new BehaviorSubject({ translateX: 100, translateY: 50, scaleX: 2, scaleY: 2 });
      const updates: UiSemanticsUpdate[] = [];
      const { frame } = mountRuntime(
        Box(
          { position: 'relative', overflow: 'hidden', width: 400, height: 300 },
          Box(
            { position: 'absolute', top: 0, left: 0, width: 400, height: 300, transform: camera$ },
            Button({ text: 'Card', position: 'absolute', left: 20, top: 10, width: 30, height: 20 })
          )
        ),
        { onCreate: runtime => runtime.onSemantics(update => updates.push(update)) }
      );
      frame(0);

      expect(updates[0].boxes.map(entry => entry.box)).toEqual([{ x: 140, y: 70, width: 60, height: 40 }]);

      camera$.next({ translateX: 0, translateY: 0, scaleX: 1, scaleY: 1 });
      frame();
      expect(updates.at(-1)!.boxes.map(entry => entry.box)).toEqual([{ x: 20, y: 10, width: 30, height: 20 }]);
    });

    it('passes over what a panned, zoomed parent draws off screen', () => {
      // A design tool's board: groups of controls under one camera box,
      // a few of them on screen. Each node under the camera used to be
      // projected through it on every step of a pan, on screen or not.
      const camera$ = new BehaviorSubject({ translateX: 0, translateY: 0, scaleX: 1, scaleY: 1 });
      const groups = Array.from({ length: 100 }, (_, group) =>
        Column(
          { position: 'absolute', left: 0, top: group * 1600 },
          ...Array.from({ length: 50 }, (_, i) => Button({ text: `Row ${group}.${i}`, width: 80, height: 30 }))
        )
      );
      const updates: UiSemanticsUpdate[] = [];
      const { runtime, frame } = mountRuntime(
        Box(
          { position: 'relative', overflow: 'hidden', width: 400, height: 600 },
          Box({ position: 'absolute', top: 0, left: 0, width: 400, height: 160_000, transform: camera$ }, ...groups)
        ),
        { onCreate: created => created.onSemantics(update => updates.push(update)) }
      );
      frame(0);

      const engine = (runtime as unknown as { engine: { screenBox(node: unknown): unknown } }).engine;
      const project = engine.screenBox.bind(engine);
      let projected = 0;
      engine.screenBox = node => {
        projected++;
        return project(node);
      };
      camera$.next({ translateX: 0, translateY: -1600, scaleX: 1, scaleY: 1 });
      frame();

      // What is on screen now (the second group), and within the margin
      // the mirror keeps around it, moved; no other group was looked at
      // node by node.
      const moved = updates.at(-1)!.boxes;
      expect(moved.length).toBeGreaterThan(0);
      expect(moved.every(entry => entry.box.y + entry.box.height > -400 && entry.box.y < 1000)).toBe(true);
      expect(projected).toBeLessThan(500);
    });

    it('looks only at what is on screen to find the boxes that moved', () => {
      // A long document, in groups as an editor renders one: thousands
      // of mirrored nodes, a screenful seen. Every node's box used to be
      // worked out on every layout frame to learn whether it was on
      // screen, which cost a keystroke in a 5,000-line editor 4 to 24 ms.
      // A group whose bounds are off screen is passed over whole now.
      const width$ = new BehaviorSubject(80);
      const groups = Array.from({ length: 100 }, (_, group) =>
        Column(
          {},
          ...Array.from({ length: 50 }, (_, i) =>
            Button({ text: `Row ${group}.${i}`, width: group === 0 && i === 0 ? width$ : 80, height: 30 })
          )
        )
      );
      const updates: UiSemanticsUpdate[] = [];
      const { runtime, frame } = mountRuntime(ScrollView({ height: 600 }, Column({}, ...groups)), {
        onCreate: created => created.onSemantics(update => updates.push(update))
      });
      frame(0);

      const engine = (runtime as unknown as { engine: { recordFor(node: unknown): unknown } }).engine;
      const read = engine.recordFor.bind(engine);
      let reads = 0;
      engine.recordFor = node => {
        reads++;
        return read(node);
      };
      width$.next(120);
      frame();

      expect(updates.at(-1)!.boxes.map(entry => entry.box.width)).toEqual([120]);
      expect(reads).toBeLessThan(500);
    });

    it('reports the focused node when focus moves, and not when it has not', () => {
      const updates: UiSemanticsUpdate[] = [];
      const { runtime, frame } = mountRuntime(
        Column(Button({ text: 'Save', focusable: true }), Button({ text: 'Cancel', focusable: true })),
        { onCreate: run => run.onSemantics(update => updates.push(update)) }
      );
      frame(0);
      // Nothing has focus and nothing had it before, so the first
      // update says nothing about focus rather than saying "null".
      expect(updates[0].focused).toBeUndefined();

      runtime.input.keyboard.keyDown('Tab', { ctrl: false, shift: false, alt: false, meta: false });
      frame();

      const focusUpdate = updates.at(-1)!;
      const first = runtime.semanticsTree().values().next().value!;
      expect(focusUpdate.focused).toBe(first.id);

      // A frame that moved nothing and focused nothing says nothing.
      const count = updates.length;
      frame();
      expect(updates).toHaveLength(count);
    });

    it('routes a press from an assistive technology to the node an ordinary click reaches', () => {
      const presses: string[] = [];
      const { runtime, frame } = mountRuntime(Column(Button({ text: 'Save', onClick: () => presses.push('save') })));
      frame(0);
      const button = [...runtime.semanticsTree().values()].find(node => node.role === 'button')!;

      runtime.applySemanticsAction({ id: button.id, action: 'click' });

      expect(presses).toEqual(['save']);
    });

    it('moves focus for a focus action, and refuses an id that has left the tree', () => {
      const { runtime, frame } = mountRuntime(
        Column(Button({ text: 'Save', focusable: true }), Button({ text: 'Cancel', focusable: true }))
      );
      frame(0);
      const buttons = [...runtime.semanticsTree().values()];

      runtime.applySemanticsAction({ id: buttons[1].id, action: 'focus' });
      expect(runtime.input.focus.focusedNode?.id).toBe(buttons[1].id);

      runtime.applySemanticsAction({ id: 'no-such-node', action: 'focus' });
      expect(runtime.input.focus.focusedNode?.id).toBe(buttons[1].id);
    });

    it('opens an inline link for a press, since a run borrows its paragraph id', () => {
      const opened: string[] = [];
      const { runtime, frame } = mountRuntime(
        Column(
          Text({
            spans: [
              { text: 'Read the ' },
              { text: 'routing guide', link: { onClick: () => opened.push('routing') } },
              { text: ' first.' }
            ]
          })
        )
      );
      frame(0);
      const link = [...runtime.semanticsTree().values()].find(node => node.role === 'link')!;

      runtime.applySemanticsAction({ id: link.id, action: 'click' });

      expect(opened).toEqual(['routing']);
    });

    it('drops a run action whose paragraph has left the tree, rather than reading it as a node', () => {
      const { runtime, frame } = mountRuntime(Column(Text({ text: 'Nothing here is a link.' })));
      frame(0);

      expect(() => runtime.applySemanticsAction({ id: 'no-such-node#run0', action: 'click' })).not.toThrow();
    });

    it("sets an editable's value for a setValue action, as an edit the app can see", () => {
      const inputs: string[] = [];
      const { runtime, frame } = mountRuntime(
        Row(EditableText({ value: 'ada', label: 'Name', onInput: event => inputs.push(event.value) }))
      );
      frame(0);
      const field = [...runtime.semanticsTree().values()].find(node => node.role === 'textbox')!;

      runtime.applySemanticsAction({ id: field.id, action: 'setValue', value: 'grace' });

      expect(inputs).toEqual(['grace']);
    });

    /**
     * What a browser test asks before it presses a control with a real
     * pointer (`gesso-testing/playwright`). A box that scrolled out of
     * view stays as it was last told, so without this the test would
     * press whatever has taken its place.
     */
    it('scrolls a revealed node into view, and says where it is and what a press there would reach', () => {
      const updates: UiSemanticsUpdate[] = [];
      const { runtime, frame } = mountRuntime(
        ScrollView(
          { width: 200, height: 100 },
          ...Array.from({ length: 10 }, (_, index) =>
            Button({ key: String(index), text: `Order ${index}`, width: 200, height: 40, flexShrink: 0 })
          )
        ),
        { onCreate: created => created.onSemantics(update => updates.push(update)) }
      );
      frame(0);
      const last = [...runtime.semanticsTree().values()].find(node => node.label === 'Order 9')!;

      // The first answer is from the layout there is, which is from before
      // the scroll, when a press there would reach the screen's root.
      runtime.applySemanticsAction({ id: last.id, action: 'reveal' });
      expect(updates.at(-1)!.reached).toEqual([last.id, 'root:0']);
      frame();
      runtime.applySemanticsAction({ id: last.id, action: 'reveal' });

      // Told once where it is in the list, and then how far the list is scrolled.
      const told = updates.flatMap(update => update.boxes).filter(({ id }) => id === last.id);
      expect(told).toEqual([{ id: last.id, box: { x: 0, y: 360, width: 200, height: 40 } }]);
      expect(updates.flatMap(update => update.scrolls ?? []).at(-1)).toMatchObject({ y: 300, height: 400 });
      const [asked, hit] = updates.at(-1)!.reached!;
      expect(asked).toBe(last.id);
      // The label drawn in the button, whose id is under the button's.
      expect(hit?.startsWith(last.id)).toBe(true);
    });

    it('names what covers a revealed node, whether or not that has a record', () => {
      for (const label of ['Saving', undefined]) {
        const updates: UiSemanticsUpdate[] = [];
        const { runtime, frame } = mountRuntime(
          Box(
            { width: 200, height: 100 },
            Button({ text: 'Save', width: 200, height: 100 }),
            Box({ position: 'absolute', top: 0, left: 0, width: 200, height: 100, label })
          ),
          { onCreate: created => created.onSemantics(update => updates.push(update)) }
        );
        frame(0);
        const [save, mirrored] = [...runtime.semanticsTree().values()];
        expect(mirrored?.label).toBe(label);

        runtime.applySemanticsAction({ id: save!.id, action: 'reveal' });

        expect(updates.at(-1)!.reached).toEqual([save!.id, 'root:0:0:1']);
      }
    });

    it('costs nothing while nothing is mirroring it', () => {
      const gap$ = new BehaviorSubject(0);
      const { frame, frames } = mountRuntime(Column({ gap: gap$ }, Button({ text: 'Save' })));
      frame(0);

      gap$.next(8);
      frame();

      // A frame that laid out but changed no semantics: without a
      // listener there is no geometry to gather and the phase is idle.
      expect(frames.at(-1)?.phases.semantics).toBe(0);
    });
  });

  it('rejects an unknown role at build time, with the nearest name', () => {
    expect(() => mountRuntime(Column(Box({ role: 'buton' as 'button' })))).toThrow(/Did you mean 'button'/);
  });

  it('rejects an unknown state the same way', () => {
    expect(() => mountRuntime(Column(Box({ role: 'checkbox', states: ['checkd' as 'checked'] })))).toThrow(
      /Did you mean 'checked'/
    );
  });
});
