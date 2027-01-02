import { BehaviorSubject, map } from 'rxjs';

import { describe, expect, it, vi } from 'vitest';

import { Box, Column, EditableText, Grid, Row, ScrollView, Text } from '../composition/UiComponents';
import type { UiElement } from '../composition/UiElement';
import { shownChildren } from '../composition/UiPageScroll';
import { UiGraphBuilder } from '../composition/UiGraphBuilder';
import { DirtyFlags } from '../graph/DirtyFlags';
import { UiGraph } from '../graph/UiGraph';
import type { UiNode } from '../graph/UiNode';
import { UiNodeType } from '../graph/UiNodeType';
import { UiFrame } from '../scheduler/UiFrame';
import { UiManualFrameClock } from '../scheduler/UiFrameClock';
import { UiScheduler } from '../scheduler/UiScheduler';
import { LayoutEngine } from './LayoutEngine';
import { Constraints } from './LayoutTypes';
import { fr, percent } from './UiLength';
import { boxShadow, type UiBoxShadow } from '../properties/UiBoxShadow';

describe('LayoutEngine invalidation', () => {
  function createHarness(initial: Constraints = Constraints.loose(400, 400)) {
    let constraints = initial;
    const graph = new UiGraph();
    const engine = new LayoutEngine();
    const clock = new UiManualFrameClock(() => {});
    const builder = new UiGraphBuilder(graph);
    let root: UiNode | undefined;
    const onFrame = vi.fn((frame: UiFrame) => {
      engine.layoutForFrame(frame, constraints, root!);
    });
    const scheduler = new UiScheduler({
      clock: callback => {
        clock.setCallback(callback);
        return clock;
      },
      dirty: graph.getDirtyNodes(),
      onFrame
    });
    graph.setDirtyListener(() => scheduler.notifyDirty());
    graph.setNodeRemovedListener((node, parent) => engine.detachNode(node, parent));
    return {
      /** The size the next frame lays out in; the caller marks the root, as a runtime does. */
      resize: (size: Constraints): void => void (constraints = size),
      graph,
      engine,
      clock,
      builder,
      scheduler,
      onFrame,
      get root() {
        if (root === undefined) {
          throw new Error('No root built yet.');
        }
        return root;
      },
      set root(node: UiNode | undefined) {
        root = node;
      }
    };
  }

  function firstFrame(h: ReturnType<typeof createHarness>): UiFrame {
    h.clock.tick(0);
    return h.onFrame.mock.calls[0][0];
  }

  describe('build and measure', () => {
    it('lays out the initial build', () => {
      const h = createHarness();
      h.root = h.builder.build(Column({ x: 'start' }, Text({ text: 'Hello', fontSize: 10 })));
      firstFrame(h);
      const text = h.root.firstChild!;
      expect(h.engine.recordFor(text)!.measuredWidth).toBe(30);
      expect(h.engine.recordFor(text)!.measuredHeight).toBe(12);
    });
  });

  describe('property invalidation', () => {
    it('re-measures a text node when its content changes', () => {
      const h = createHarness();
      h.root = h.builder.build(Column({ x: 'start' }, Text({ text: 'Hello', fontSize: 10 })));
      firstFrame(h);
      const text = h.root.firstChild!;
      expect(h.engine.recordFor(text)!.measuredWidth).toBe(30);

      h.graph.updateProperty(text.id, 'text', 'HelloWorld', DirtyFlags.Content | DirtyFlags.Layout);
      h.clock.tick(0);
      expect(h.engine.recordFor(text)!.measuredWidth).toBe(60);
    });

    it('re-measures when a layout property changes', () => {
      const h = createHarness();
      h.root = h.builder.build(Column({ x: 'start' }, Text({ text: 'Hello', fontSize: 10 })));
      firstFrame(h);
      const root = h.root;
      const text = root.firstChild!;
      expect(h.engine.recordFor(text)!.measuredWidth).toBe(30);
      expect(h.engine.recordFor(text)!.x).toBe(0);

      h.graph.updateProperty(root.id, 'padding', 10, DirtyFlags.Layout);
      h.clock.tick(0);
      expect(h.engine.recordFor(text)!.measuredWidth).toBe(30);
      expect(h.engine.recordFor(text)!.x).toBe(10);
    });

    it('skips measurement for a transform-only change', () => {
      const h = createHarness();
      h.root = h.builder.build(
        Column(
          ScrollView(
            { width: 200, height: 100 },
            Text({ text: 'A', fontSize: 50 }),
            Text({ text: 'B', fontSize: 50 }),
            Text({ text: 'C', fontSize: 50 })
          )
        )
      );
      const scroll = h.root.firstChild!;
      firstFrame(h);
      expect(h.engine.recordFor(scroll)!.scrollY).toBe(0);
      expect(h.engine.recordFor(scroll)!.contentHeight).toBe(180);

      h.graph.updateProperty(scroll.id, 'scrollY', 30, DirtyFlags.Transform);
      h.clock.tick(0);
      expect(h.engine.recordFor(scroll)!.scrollY).toBe(30);
    });

    it('clears dirty state after the frame', () => {
      const h = createHarness();
      h.root = h.builder.build(Column({ x: 'start' }, Text({ text: 'Hello', fontSize: 10 })));
      const text = h.root.firstChild!;
      firstFrame(h);
      expect(text.isDirty()).toBe(false);
    });
  });

  describe('a text asked again with the height it just took', () => {
    const page = (texts: ReturnType<typeof Text>[]) => Column({ width: 200, height: 2000 }, ...texts);
    const long = 'several words that wrap onto more than one line here';

    it('is not measured again', () => {
      const h = createHarness(Constraints.loose(400, 4000));
      h.root = h.builder.build(page(Array.from({ length: 20 }, () => Text({ text: long, fontSize: 10 }))));
      firstFrame(h);
      // The column and its twenty texts, once each; each text was twice.
      expect(h.engine.stats.measured).toBe(21);
    });

    it('still takes the height it is given when that is another', () => {
      // Stretched taller than its line, flexed, held to a share of a
      // height only now definite, sized by a ratio, and shrunk to fit.
      const h = createHarness(Constraints.loose(400, 4000));
      h.root = h.builder.build(
        Column(
          { width: 200, height: 400 },
          Row({ y: 'stretch' }, Text({ text: 'ab', fontSize: 10 }), Text({ text: long, fontSize: 10, width: 60 })),
          Text({ text: 'grows', fontSize: 10, flex: 1 }),
          Text({ text: 'half', fontSize: 10, height: percent(50) }),
          Text({ text: 'ratio', fontSize: 10, width: 40, aspectRatio: 2 })
        )
      );
      firstFrame(h);
      const box = (node: UiNode) => h.engine.recordFor(node)!;
      const [row, grows, half, ratio] = [...childrenOf(h.root)];
      const [short, tall] = [...childrenOf(row)];
      expect(box(short).height).toBe(box(tall).height);
      expect(box(half).height).toBe(200);
      expect(box(ratio).height).toBe(20);
      expect(box(grows).height).toBe(400 - 200 - 20 - box(row).height);
    });
  });

  /**
   * An edit lays out what it can reach, and the result has to be the one
   * the same tree gets laid out fresh. Each tree here is the smallest a
   * random search found where it was not.
   */
  describe('an edit ends where a fresh layout does', () => {
    const boxes = (h: ReturnType<typeof createHarness>) => {
      const out: string[] = [];
      const visit = (node: UiNode, path: string): void => {
        const { x, y, width, height } = h.engine.recordFor(node)!;
        out.push(`${path} ${node.type} ${[x, y, width, height].map(n => Math.round(n * 100) / 100).join(' ')}`);
        let index = 0;
        for (const child of childrenOf(node)) visit(child, `${path}.${index++}`);
      };
      visit(h.root!, 'root');
      return out;
    };
    const page = (...children: UiElement[]) => Column({ width: percent(100), height: percent(100) }, ...children);
    const words = (count: number) =>
      'some words of several lengths that wrap onto more than one line'.split(' ').slice(0, count).join(' ');

    function fresh(tree: UiElement, size: Constraints) {
      const h = createHarness(size);
      h.root = h.builder.build(tree);
      firstFrame(h);
      return h;
    }

    it.each<[string, () => UiElement]>([
      [
        'a text beside something wider than both windows',
        () =>
          page(
            Box(
              { position: 'absolute' },
              Text({ text: words(7) }),
              Grid({ columns: [fr(1), fr(1)] }, Column(Text({ text: 'some' }), Text({ text: words(4) })))
            )
          )
      ],
      [
        'a row in a box its other child gives its width',
        () =>
          page(
            Box(
              {},
              Box(
                {},
                Row(
                  {},
                  Text({ text: words(5), flexGrow: 0.5, flexBasis: 0 }),
                  Text({ text: words(2) }),
                  Box({ width: 20 })
                ),
                Text({ text: words(5) })
              )
            )
          )
      ]
    ])('when the window widens: %s', (_, tree) => {
      const narrow = Constraints.tight(300, 400);
      const wide = Constraints.tight(340, 300);
      const h = createHarness(narrow);
      h.root = h.builder.build(tree());
      firstFrame(h);
      h.resize(wide);
      h.graph.markDirty(h.root, DirtyFlags.Layout);
      h.clock.tick(0);
      expect(boxes(h)).toEqual(boxes(fresh(tree(), wide)));
    });

    it.each<[string, (count: number) => UiElement, number, number]>([
      [
        'a share of the height of a scroller its content sizes',
        n => page(Box({ flex: 1 }, ScrollView({}, Box({ height: percent(33) }, Text({ text: words(n) }))))),
        1,
        12
      ],
      [
        'a share of the width of a row its content sizes',
        n => page(Box({ height: 20 }, Row({}, Column({ width: percent(50) }, Text({ text: words(n) }))))),
        3,
        2
      ],
      [
        'a cell of a grid stretched across a column its content sizes',
        n =>
          page(
            Box({ flexBasis: 20 }, Column({}, Grid({ height: 120, columns: [fr(1), fr(1)] }, Text({ text: words(n) }))))
          ),
        6,
        5
      ]
    ])('when a text changes in %s', (_, tree, before, after) => {
      const size = Constraints.tight(300, 400);
      const h = createHarness(size);
      h.root = h.builder.build(tree(before));
      firstFrame(h);
      h.graph.updateProperty(findText(h.root).id, 'text', words(after), DirtyFlags.Content | DirtyFlags.Layout);
      h.clock.tick(0);
      expect(boxes(h)).toEqual(boxes(fresh(tree(after), size)));
    });

    it('when the content grows in an item with a height and a smaller basis', () => {
      // The basis is where it starts and the height only caps its
      // automatic minimum, which is its content.
      const size = Constraints.tight(300, 400);
      const tree = (height: number | undefined) =>
        page(Box({ height: percent(100), flexBasis: 40 }, Text({ text: 'some', height })));
      const h = createHarness(size);
      h.root = h.builder.build(tree(undefined));
      firstFrame(h);
      h.graph.updateProperty(findText(h.root).id, 'height', 90, DirtyFlags.Layout);
      h.clock.tick(0);
      expect(h.engine.recordFor(h.root.firstChild!)!.height).toBe(90);
      expect(boxes(h)).toEqual(boxes(fresh(tree(90), size)));
    });

    it('and still lays out only the item when its size is its own', () => {
      const h = createHarness(Constraints.tight(300, 400));
      h.root = h.builder.build(
        page(
          ...Array.from({ length: 20 }, () =>
            Box({ width: 200, height: 18 }, Text({ text: 'row', width: 50, height: 10 }))
          )
        )
      );
      firstFrame(h);
      h.graph.updateProperty(findText(h.root).id, 'text', 'changed', DirtyFlags.Content | DirtyFlags.Layout);
      h.clock.tick(0);
      expect(h.engine.stats.relayoutRoots).toBe(1);
      expect(h.engine.stats.measured).toBeLessThanOrEqual(2);
    });
  });

  describe('structure invalidation', () => {
    it('drops layout records for removed nodes', () => {
      const h = createHarness();
      h.root = h.builder.build(Column(Text({ text: 'A' }), Text({ text: 'B' })));
      firstFrame(h);
      const second = h.root.lastChild!;
      expect(h.engine.recordFor(second)).toBeDefined();

      h.root = h.builder.build(Column(Text({ text: 'A' })));
      h.clock.tick(0);
      expect(h.engine.recordFor(second)).toBeUndefined();
    });

    it('lays out newly added children', () => {
      const h = createHarness();
      h.root = h.builder.build(Column(Text({ text: 'A', fontSize: 10 })));
      firstFrame(h);
      expect(h.root.firstChild!.nextSibling).toBeNull();

      h.root = h.builder.build(Column(Text({ text: 'A', fontSize: 10 }), Text({ text: 'B', fontSize: 10 })));
      h.clock.tick(0);
      const second = h.root.firstChild!.nextSibling!;
      expect(h.engine.recordFor(second)).toBeDefined();
      expect(h.engine.recordFor(second)!.y).toBe(12);
    });
  });

  describe('node type handling', () => {
    it('lays out a ScrollView subtree built via the builder', () => {
      const h = createHarness();
      h.root = h.builder.build(Column(ScrollView({ width: 200, height: 100 }, Text({ text: 'Hello', fontSize: 10 }))));
      firstFrame(h);
      const scroll = h.root.firstChild!;
      const rec = h.engine.recordFor(scroll)!;
      expect(rec.width).toBe(200);
      expect(rec.height).toBe(100);
      expect(h.engine.recordFor(scroll.firstChild!)).toBeDefined();
    });
  });

  describe('removal', () => {
    /**
     * The engine is told about a removal once, with the root of what
     * was removed, and walks down from there to drop every record under
     * it. It used to be told only after the graph had unlinked each
     * removed node from its parent, so the walk found no children and
     * dropped the root's record alone. A virtualised list leaked the
     * records of every row's cells, and the sticky and absolute nodes
     * among them were walked on every frame after: gessosheet's frame
     * cost rose half a millisecond with each scroll through its grid.
     */
    it('drops the record of every node under a removed one', () => {
      const h = createHarness();
      h.root = h.builder.build(
        Column(
          Row(Text({ text: 'A', fontSize: 10 }), Box({ width: 10, height: 10, position: 'sticky', top: 0 })),
          Text({ text: 'B', fontSize: 10 })
        )
      );
      firstFrame(h);
      const row = h.root.firstChild!;
      const text = row.firstChild!;
      const sticky = row.lastChild!;
      expect(h.engine.recordFor(text)).toBeDefined();
      expect(h.engine.recordFor(sticky)).toBeDefined();

      h.graph.removeNode(row);
      h.clock.tick(0);

      expect(h.engine.recordFor(row)).toBeUndefined();
      expect(h.engine.recordFor(text)).toBeUndefined();
      expect(h.engine.recordFor(sticky)).toBeUndefined();
    });
  });

  describe('declarative props', () => {
    it('lays out a Column built with gap and padding props', () => {
      const h = createHarness();
      h.root = h.builder.build(
        Column({ gap: 8, padding: 4 }, Text({ text: 'Hello', fontSize: 10 }), Text({ text: 'World', fontSize: 10 }))
      );
      firstFrame(h);
      const first = h.root.firstChild!;
      const second = first.nextSibling!;
      expect(h.engine.recordFor(first)!.x).toBe(4);
      expect(h.engine.recordFor(first)!.y).toBe(4);
      expect(h.engine.recordFor(second)!.x).toBe(4);
      expect(h.engine.recordFor(second)!.y).toBe(24);
    });

    it('re-lays out when a declarative gap prop changes via binding', () => {
      const h = createHarness();
      const gap$ = new BehaviorSubject(8);
      h.root = h.builder.build(
        Column({ gap: gap$, padding: 4 }, Text({ text: 'Hello', fontSize: 10 }), Text({ text: 'World', fontSize: 10 }))
      );
      firstFrame(h);
      const second = h.root.firstChild!.nextSibling!;
      expect(h.engine.recordFor(second)!.y).toBe(24);

      gap$.next(20);
      h.clock.tick(0);
      expect(h.engine.recordFor(second)!.y).toBe(36);
    });
  });

  describe('resolved property memo', () => {
    it('re-reads a margin the previous frame already resolved', () => {
      // A node's resolved properties are memoized for the length of one
      // pass and the stamp is then left on the record, which is only
      // safe because every pass has a new number. Records survive an
      // incremental frame (a full `layout` throws them away, so this is
      // the path where a stamp could be believed twice), so this is
      // what says the counter is bumped per frame and not per engine.
      const h = createHarness();
      const marginLeft$ = new BehaviorSubject(5);
      h.root = h.builder.build(Column(Text({ text: 'Hello', fontSize: 10, marginLeft: marginLeft$ })));
      firstFrame(h);
      const text = h.root.firstChild!;
      expect(h.engine.recordFor(text)!.x).toBe(5);

      marginLeft$.next(30);
      h.clock.tick(0);
      expect(h.engine.recordFor(text)!.x).toBe(30);
    });
  });

  describe('paint extents', () => {
    it('grows the extent of ancestors a frame did not place when a descendant moves past them', () => {
      // The wrapper is 50 tall, and the badge inside it moves to 200: the
      // frame lays out from the badge's container, so the wrapper and the
      // root are never placed, and a renderer culling by their stale
      // extents would drop the badge.
      const h = createHarness(Constraints.tight(400, 400));
      const top = new BehaviorSubject(10);
      const badge = Box({ position: 'absolute', top, left: 10, width: 30, height: 30 });
      h.root = h.builder.build(
        Column({ x: 'stretch' }, Box({ height: 50, position: 'relative' }, Box({ width: 100, height: 40 }, badge)))
      );
      firstFrame(h);
      const wrapper = h.root.firstChild!;
      expect(h.engine.recordFor(wrapper)!.extentMaxY).toBe(50);
      top.next(200);
      h.clock.tick(0);
      const extent = h.engine.recordFor(wrapper)!;
      expect(extent.extentMaxY).toBeGreaterThanOrEqual(230);
      expect(h.engine.recordFor(h.root)!.extentMaxY).toBeGreaterThanOrEqual(230);
    });

    it('grows and shrinks a node and its ancestors with its shadows, though a shadow lays nothing out', () => {
      const h = createHarness(Constraints.tight(400, 400));
      const shadows = new BehaviorSubject<readonly UiBoxShadow[]>([]);
      const card = Box({ width: 100, height: 40, boxShadows: shadows });
      h.root = h.builder.build(Column({ x: 'start' }, Box({ height: 50 }, card)));
      firstFrame(h);
      const wrapper = h.root.firstChild!;
      const node = wrapper.firstChild!;
      expect(h.engine.recordFor(node)!.extentMaxX).toBe(100);

      shadows.next([boxShadow(30, 0, 4, 0, '#000'), boxShadow(0, 0, 0, 2, '#000', true)]);
      h.clock.tick(0);
      expect(h.engine.stats.measured).toBe(0);
      const rec = h.engine.recordFor(node)!;
      // 30 across, plus the blur's reach of 6, rounded out; the inset
      // shadow paints inside the box and reaches nothing.
      expect(rec.extentMaxX).toBeGreaterThanOrEqual(136);
      expect(rec.extentMinX).toBeLessThanOrEqual(-6 + 30);
      expect(rec.extentMinY).toBeLessThanOrEqual(-6);
      expect(h.engine.recordFor(wrapper)!.extentMaxX).toBeGreaterThanOrEqual(136);
      expect(h.engine.recordFor(h.root)!.extentMaxX).toBeGreaterThanOrEqual(136);

      shadows.next([]);
      h.clock.tick(0);
      expect(h.engine.recordFor(node)!.extentMaxX).toBe(100);
    });
  });

  describe('scroll offsets', () => {
    it("clamps the offsets of the fields a frame laid out, not every field's", () => {
      // A document of fields: typing into one lays out that one, and a
      // frame that clamped every field's text scroll did five thousand
      // in a 5,000-line document for each key.
      const h = createHarness(Constraints.tight(400, 4000));
      const texts = Array.from({ length: 200 }, (_, i) => new BehaviorSubject(`Line ${i}`));
      h.root = h.builder.build(
        Column({ x: 'stretch' }, ...texts.map(text => EditableText({ value: text, fontSize: 10 })))
      );
      firstFrame(h);
      const clamp = vi.spyOn(
        h.engine as unknown as { applyScrollOffset(node: UiNode, field: boolean): void },
        'applyScrollOffset'
      );
      texts[7]!.next('Line 7, edited');
      h.clock.tick(0);
      expect(clamp.mock.calls.length).toBeLessThan(5);
    });
  });

  describe('a size taken from content', () => {
    /**
     * A column whose last item grows from its content, holding a page
     * that is 100% of it and a list that grows to fill the page: the
     * shape of an application shell. The item's flex base is the page's
     * content, measured while the 100% has nothing to resolve against,
     * so content arriving in the list changes how the column shares its
     * height. Laid out again from the root, the bar above has shrunk;
     * the frame has to agree, however deep the change was.
     */
    function shell(rows: BehaviorSubject<number>, list: 'column' | 'scroll') {
      const content = Box({ height: rows, flexShrink: 0 });
      return Column(
        { height: 300, x: 'stretch' },
        Row({ height: 48 }, Box({ width: 10, height: 26 })),
        Box(
          { flexGrow: 1, minHeight: 0, x: 'stretch', y: 'stretch' },
          Column(
            { height: percent(100) },
            list === 'scroll'
              ? ScrollView({ flexGrow: 1 }, Column({ height: percent(100) }, content))
              : Column({ flexGrow: 1 }, content)
          )
        )
      );
    }

    it('lets a lone item that fills its line bound a relayout below it', () => {
      // An application shell: a row holding one region that grows and
      // shrinks to fill it, and a list inside that region. The region's
      // base is its content, but nothing about the base can change its
      // size, so the rows coming and going in the list are laid out
      // from near the list, not from the root.
      const h = createHarness(Constraints.tight(400, 300));
      const rows = new BehaviorSubject(5);
      const list = ScrollView(
        { flexGrow: 1, flexBasis: 0 },
        rows.pipe(map(n => Array.from({ length: n }, (_, i) => Box({ key: String(i), height: 20, flexShrink: 0 }))))
      );
      h.root = h.builder.build(
        Row(
          { width: 400, height: 300 },
          Row({ flexGrow: 1, minWidth: 0 }, Column({ width: percent(100), height: percent(100) }, list))
        )
      );
      firstFrame(h);
      rows.next(6);
      h.clock.tick(0);
      expect(h.engine.stats.fullLayout).toBe(false);
      expect(h.engine.stats.measured).toBeLessThan(6);
    });

    for (const list of ['column', 'scroll'] as const) {
      it(`re-measures the flex base when content arrives below a boundary (${list})`, () => {
        const h = createHarness(Constraints.tight(400, 300));
        const rows = new BehaviorSubject(10);
        h.root = h.builder.build(shell(rows, list));
        firstFrame(h);
        const bar = h.root.firstChild!;
        expect(h.engine.recordFor(bar)!.height).toBe(48);

        rows.next(2000);
        h.clock.tick(0);
        const fresh = new LayoutEngine();
        fresh.layout(h.root, Constraints.tight(400, 300));
        expect(fresh.recordFor(bar)!.height).toBe(26);
        expect(h.engine.recordFor(bar)!.height).toBe(26);
      });
    }
  });

  it('marks the parent dirty when children change via build', () => {
    const h = createHarness();
    h.root = h.builder.build(Column(Text({ text: 'A' })));
    firstFrame(h);
    h.onFrame.mockClear();

    h.root = h.builder.build(Column(Text({ text: 'A' }), Text({ text: 'B' })));
    const frame = firstFrame(h);
    expect(frame.nodes).toContain(h.root);
    expect(frame.dirtyFlagsFor(h.root)).toBe(DirtyFlags.Children);
  });

  /**
   * Whether a frame moved a box, as a renderer drawing only what changed
   * asks it. A label ticking in a box of fixed size moves nothing; it
   * used to count as moving something, and every such frame was drawn
   * whole.
   */
  describe('geometry version', () => {
    const LAYOUT = DirtyFlags.Content | DirtyFlags.Layout;

    it('stays put for new words in a text whose box keeps its size', () => {
      const h = createHarness();
      h.root = h.builder.build(
        Row({ x: 'start' }, Text({ text: '0:10', width: 60, fontSize: 10 }), Box({ width: 20 }))
      );
      firstFrame(h);
      const before = h.engine.geometryVersion;

      h.graph.updateProperty(h.root.firstChild!.id, 'text', '0:11', LAYOUT);
      h.clock.tick(0);
      expect(h.engine.geometryVersion).toBe(before);
    });

    it('moves for new words that change the box, and the boxes after it', () => {
      const h = createHarness();
      h.root = h.builder.build(Row({ x: 'start' }, Text({ text: '0:10', fontSize: 10 }), Box({ width: 20 })));
      firstFrame(h);
      const before = h.engine.geometryVersion;

      h.graph.updateProperty(h.root.firstChild!.id, 'text', '10:10', LAYOUT);
      h.clock.tick(0);
      expect(h.engine.geometryVersion).not.toBe(before);
    });

    it('moves for a node with children laid out again, though no box moved', () => {
      const h = createHarness();
      h.root = h.builder.build(Column({ x: 'start' }, Box({ width: 50, height: 50 }, Box({ width: 80, height: 80 }))));
      firstFrame(h);
      const before = h.engine.geometryVersion;

      // A clip let go of lets the child out of its parent's box.
      h.graph.updateProperty(h.root.firstChild!.id, 'overflow', 'hidden', DirtyFlags.Layout | DirtyFlags.Paint);
      h.clock.tick(0);
      expect(h.engine.geometryVersion).not.toBe(before);
    });

    it('stays put for a sticky header shifted by its own list scrolling', () => {
      const h = createHarness();
      h.root = h.builder.build(
        ScrollView(
          { width: 100, height: 100 },
          Column(
            { x: 'start' },
            Box({ width: 60, height: 20, position: 'sticky', top: 0 }),
            Box({ width: 60, height: 400 })
          )
        )
      );
      firstFrame(h);
      const header = shownChildren(h.root)[0]!.firstChild!;
      const before = h.engine.geometryVersion;

      // The list scrolls and the header stays at its top: a shift, held
      // in the list's clip, which the frame draws again anyway.
      h.graph.updateProperty(h.root.id, 'scrollY', 50, DirtyFlags.Transform);
      h.clock.tick(0);
      expect(h.engine.recordFor(header)!.stickyOffsetY).toBe(50);
      expect(h.engine.geometryVersion).toBe(before);
    });

    /** A list of ten rows in a container 100 tall, the second row a ref. */
    function scrolledRows(rowProps: Record<string, unknown> = {}) {
      const h = createHarness();
      h.root = h.builder.build(
        Column(
          { x: 'start' },
          ScrollView(
            { width: 100, height: 100 },
            Column(
              { x: 'start' },
              ...Array.from({ length: 10 }, (_, index) =>
                Box({ width: 80, height: 30, ...(index === 1 ? rowProps : {}) })
              )
            )
          )
        )
      );
      firstFrame(h);
      const scroll = h.root.firstChild!;
      let content = scroll.firstChild!;
      while (content.firstChild !== null && content.firstChild.firstChild !== null) {
        content = content.firstChild;
      }
      const row = content.firstChild!.nextSibling!;
      return { h, scroll, row };
    }

    it('stays put for a box that moves inside a container scrolled on the same frame', () => {
      const { h, scroll, row } = scrolledRows();
      const before = h.engine.geometryVersion;

      // What a virtual list does on a scroll: a row changes size, or is
      // recycled to the other end, while the list scrolls. All of it is
      // inside the list's clip, which the frame draws again anyway.
      h.graph.updateProperty(row.id, 'height', 45, DirtyFlags.Layout);
      h.graph.updateProperty(scroll.id, 'scrollY', 40, DirtyFlags.Transform);
      h.clock.tick(0);
      expect(h.engine.recordFor(row.nextSibling!)!.y).toBe(75);
      expect(h.engine.geometryVersion).toBe(before);
    });

    it('moves for the same box when the container did not scroll', () => {
      const { h, row } = scrolledRows();
      const before = h.engine.geometryVersion;

      h.graph.updateProperty(row.id, 'height', 45, DirtyFlags.Layout);
      h.clock.tick(0);
      expect(h.engine.geometryVersion).not.toBe(before);
    });

    it('moves for a lifted box inside the scrolled container, which is drawn outside its clip', () => {
      const { h, scroll, row } = scrolledRows({ lift: true });
      expect(h.engine.recordFor(row)!.lifted).toBe(true);
      const before = h.engine.geometryVersion;

      h.graph.updateProperty(row.id, 'height', 45, DirtyFlags.Layout);
      h.graph.updateProperty(scroll.id, 'scrollY', 40, DirtyFlags.Transform);
      h.clock.tick(0);
      expect(h.engine.geometryVersion).not.toBe(before);
    });

    it('moves for a box in a subtree whose moves are kept apart, when the container around it scrolls', () => {
      // A view the page scrolls: its content is kept as tiles, which a scroll moves and paints none of. Nothing
      // draws the view's box again, so what moved in it has to be said.
      const { h, scroll, row } = scrolledRows();
      const content = row.parent!;
      h.engine.trackMoves(content);
      h.engine.takeMoves();
      const before = h.engine.geometryVersion;

      h.graph.updateProperty(row.id, 'height', 45, DirtyFlags.Layout);
      h.graph.updateProperty(scroll.id, 'scrollY', 40, DirtyFlags.Transform);
      h.clock.tick(0);
      const moved = h.engine.takeMoves().scopes?.get(content);
      expect(moved?.complete).toBe(true);
      expect(moved?.nodes.get(row.nextSibling!)).toMatchObject({ y: 60 });
      expect(h.engine.geometryVersion).not.toBe(before);
    });

    it('stays put for a box in a container that scrolls inside the subtree whose moves are kept apart', () => {
      // The pixels kept are of what holds the container: its box is painted again whole, as on a canvas.
      const { h, scroll, row } = scrolledRows();
      const root = h.root!;
      h.engine.trackMoves(root);
      h.engine.takeMoves();
      const before = h.engine.geometryVersion;

      h.graph.updateProperty(row.id, 'height', 45, DirtyFlags.Layout);
      h.graph.updateProperty(scroll.id, 'scrollY', 40, DirtyFlags.Transform);
      h.clock.tick(0);
      expect(h.engine.takeMoves().scopes?.get(root)?.nodes.has(row.nextSibling!)).toBe(false);
      expect(h.engine.geometryVersion).toBe(before);
    });

    describe('takeMoves', () => {
      function rows() {
        const h = createHarness();
        h.root = h.builder.build(
          Column({ x: 'start' }, Box({ width: 50, height: 20 }), Box({ width: 50, height: 20 }))
        );
        firstFrame(h);
        h.engine.takeMoves();
        return { h, first: h.root.firstChild!, second: h.root.firstChild!.nextSibling! };
      }

      it('says where a box was drawn before it moved, and its oldest place over two passes', () => {
        const { h, first, second } = rows();
        h.graph.updateProperty(first.id, 'height', 30, DirtyFlags.Layout);
        h.clock.tick(0);
        h.graph.updateProperty(first.id, 'height', 45, DirtyFlags.Layout);
        h.clock.tick(0);

        const moves = h.engine.takeMoves();
        expect(moves.complete).toBe(true);
        // The second row went from 20 to 30 to 45, and was drawn at 20.
        expect(moves.nodes.get(second)).toMatchObject({ y: 20, extentMinY: 20, extentMaxY: 40 });
        expect(h.engine.recordFor(second)!.y).toBe(45);
        // Taken, so the next frame starts again.
        expect(h.engine.takeMoves().nodes.size).toBe(0);
      });

      it('says where a transformed box was drawn, with the transform it had', () => {
        const { h, first } = rows();
        h.graph.updateProperty(first.id, 'transform', { translateX: 10 }, DirtyFlags.Paint | DirtyFlags.Transform);
        h.clock.tick(0);
        h.engine.takeMoves();
        h.graph.updateProperty(first.id, 'transform', { translateX: 30 }, DirtyFlags.Paint | DirtyFlags.Transform);
        h.clock.tick(0);

        expect(h.engine.takeMoves().nodes.get(first)?.transform).toEqual({ translateX: 10 });
      });

      it('says a node added was drawn nowhere, and one taken away where it was and under whom', () => {
        const { h, first } = rows();
        const added = h.graph.createNode('added', UiNodeType.Box);
        added.setProperty('width', 10);
        added.setProperty('height', 10);
        h.graph.appendChild(h.root!, added);
        h.graph.markDirty(h.root!, DirtyFlags.Children | DirtyFlags.Layout);
        h.clock.tick(0);
        const adding = h.engine.takeMoves();
        expect(adding.complete).toBe(true);
        expect(adding.nodes.get(added)).toMatchObject({ added: true });

        h.graph.removeNode(first);
        h.clock.tick(0);
        const removing = h.engine.takeMoves();
        expect(removing.complete).toBe(true);
        expect(removing.nodes.get(first)).toMatchObject({ parent: h.root, y: 0, extentMaxY: 20 });
      });

      describe('of a node whose children alone changed', () => {
        function stacked() {
          const h = createHarness();
          const over = { position: 'absolute', left: 0, top: 0, width: 50, height: 20 } as const;
          h.root = h.builder.build(Box({ width: 100, height: 100 }, Box(over), Box(over)));
          firstFrame(h);
          h.engine.takeMoves();
          return { h, first: h.root.firstChild!, second: h.root.firstChild!.nextSibling! };
        }

        it('says nothing of the children that stay as one is added or taken away', () => {
          const { h, first, second } = stacked();
          const added = h.graph.createNode('added', UiNodeType.Box);
          for (const [name, value] of Object.entries({
            position: 'absolute',
            left: 60,
            top: 0,
            width: 10,
            height: 10
          })) {
            added.setProperty(name, value);
          }
          h.graph.appendChild(h.root!, added);
          h.graph.markDirty(h.root!, DirtyFlags.Children);
          h.clock.tick(0);
          const adding = h.engine.takeMoves();
          expect(adding.complete).toBe(true);
          expect([...adding.nodes.keys()]).toEqual([added]);

          h.graph.removeNode(added);
          h.clock.tick(0);
          const removing = h.engine.takeMoves();
          expect(removing.complete).toBe(true);
          expect([...removing.nodes.keys()]).toEqual([added]);
          expect(removing.nodes.has(first) || removing.nodes.has(second)).toBe(false);
        });

        it('says where each child is when one is moved among the others, though none of them moves', () => {
          const { h, first, second } = stacked();
          h.graph.moveWithin(first, null);
          h.graph.markDirty(h.root!, DirtyFlags.Children);
          h.clock.tick(0);
          const moves = h.engine.takeMoves();
          expect(moves.nodes.get(first)).toMatchObject({ x: 0, y: 0 });
          expect(moves.nodes.get(second)).toMatchObject({ x: 0, y: 0 });
          // Noted once: the next child added says nothing of them.
          h.graph.removeNode(second);
          h.clock.tick(0);
          expect(h.engine.takeMoves().nodes.has(first)).toBe(false);
        });
      });

      it('keeps the moves of a tracked subtree whole when the rest moved too much to keep', () => {
        const h = createHarness(Constraints.loose(400, 100_000));
        const many = Array.from({ length: 4200 }, () => Box({ width: 10, height: 2 }));
        h.root = h.builder.build(
          Row(
            { x: 'start', y: 'start' },
            Column({ x: 'start' }, ...many),
            Column({ x: 'start' }, Box({ width: 50, height: 20 }), Box({ width: 50, height: 20 }))
          )
        );
        firstFrame(h);
        const chrome = h.root.firstChild!;
        const content = chrome.nextSibling!;
        h.engine.trackMoves(content);
        // Moves before tracking began were not kept: the first take says so.
        expect(h.engine.takeMoves().scopes?.get(content)?.complete).toBe(false);

        h.graph.updateProperty(chrome.firstChild!.id, 'height', 3, DirtyFlags.Layout);
        h.clock.tick(0);
        const chromeMoved = h.engine.takeMoves();
        expect(chromeMoved.complete).toBe(false);
        expect(chromeMoved.scopes?.get(content)).toMatchObject({ complete: true });
        expect(chromeMoved.scopes?.get(content)?.nodes.size).toBe(0);

        const second = content.lastChild!;
        h.graph.updateProperty(content.firstChild!.id, 'height', 30, DirtyFlags.Layout);
        h.clock.tick(0);
        const contentMoved = h.engine.takeMoves().scopes?.get(content);
        expect(contentMoved?.complete).toBe(true);
        expect(contentMoved?.nodes.get(second)).toMatchObject({ y: 20 });

        h.engine.untrackMoves(content);
        expect(h.engine.takeMoves().scopes).toBeUndefined();
      });

      it("keeps a node taken out of a tracked subtree in that subtree's moves, from the parent it left", () => {
        const h = createHarness(Constraints.loose(400, 400));
        h.root = h.builder.build(
          Row(
            { x: 'start', y: 'start' },
            Column({ x: 'start' }, Box({ width: 50, height: 20 })),
            Column({ x: 'start' }, Box({ width: 50, height: 20 }), Box({ width: 50, height: 20 }))
          )
        );
        firstFrame(h);
        const content = h.root.lastChild!;
        h.engine.trackMoves(content);
        h.engine.takeMoves();
        const first = content.firstChild!;
        h.graph.removeNode(first);
        h.clock.tick(0);
        const removing = h.engine.takeMoves().scopes?.get(content);
        expect(removing?.complete).toBe(true);
        expect(removing?.nodes.get(first)).toMatchObject({ parent: content, y: 0 });
      });
    });

    it('moves for a sticky leaf laid out again', () => {
      const h = createHarness();
      h.root = h.builder.build(
        ScrollView(
          { width: 100, height: 100 },
          Text({ text: 'Head', width: 60, position: 'sticky', top: 0, fontSize: 10 }),
          Box({ height: 400 })
        )
      );
      firstFrame(h);
      const sticky = h.root.firstChild!.firstChild ?? h.root.firstChild!;
      const before = h.engine.geometryVersion;

      h.graph.updateProperty(sticky.id, 'text', 'Feet', LAYOUT);
      h.clock.tick(0);
      expect(h.engine.geometryVersion).not.toBe(before);
    });
  });
});

function* childrenOf(node: UiNode): Iterable<UiNode> {
  for (let child = node.firstChild; child !== null; child = child.nextSibling) yield child;
}

/** The first text under `node`, depth first. */
function findText(node: UiNode): UiNode {
  const search = (at: UiNode): UiNode | undefined => {
    if (at.type === UiNodeType.Text) return at;
    for (const child of childrenOf(at)) {
      const found = search(child);
      if (found !== undefined) return found;
    }
    return undefined;
  };
  return search(node)!;
}
