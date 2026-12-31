import { BehaviorSubject, map } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  Box,
  Column,
  isImplicitNode,
  percent,
  pageScrollByDefault,
  ScrollView,
  shownChildren,
  shownParent,
  transform,
  UiNodeType,
  type UiNode,
  DirtyFlags,
  EditableText
} from 'gesso-core';
import { surfaceIdOf } from 'gesso-core/internal';
import { InspectionService } from '../app/InspectionService';
import { ScrollService } from '../app/ScrollService';

import { mountRuntime as mountAlone, type MountedRuntime } from '../app/RuntimeTestUtils';
import type { SurfaceCommand } from './SurfaceProtocol';
import { surfaces } from './SurfaceRegistry';

/**
 * A list the page scrolls: a scroll container that is a surface, its rows
 * in its `surfaceContent`. The page's camera and the list's offset stay
 * one, whichever of them moved.
 */
let ids = 0;
let commands: SurfaceCommand[];

beforeEach(() => {
  commands = [];
  surfaces.attach(command => commands.push(command));
});

afterEach(() => {
  surfaces.attach(null);
});

function list(rows: BehaviorSubject<number> = new BehaviorSubject(100)) {
  const id = `scroll-surface-${++ids}`;
  let scroller: UiNode | null = null;
  const scroll = ScrollView(
    { width: 800, height: 600, surface: id, ref: (node: UiNode | null) => (scroller = node) },
    Column({ width: 800, surfaceContent: true }, Box({ width: 800, height: rows }))
  );
  const mounted = mountRuntime(Box({ width: 800, height: 600 }, scroll));
  drain(mounted);
  return {
    id,
    mounted,
    byHand: () => mounted.runtime.services.get(ScrollService).scrolledByHandAt(scroller!),
    scrollY: () => mounted.runtime['engine'].recordFor(scroller!)!.scrollY,
    report: (y: number) =>
      surfaces.receive({ type: 'surfaceCamera', id, camera: { x: 0, y, scale: 1 }, moving: true, seq: applied(id) })
  };
}

/** The last camera the worker set on a surface (its \`seq\`), which a page that has applied it reports with. */
function applied(id: string): number {
  const set = of(id, 'set').at(-1);
  return set?.kind === 'set' ? set.seq : 0;
}

/** Mounted with a page to show its surfaces: one with none has none (\`ScrollSurfaces.sync\`). */
function mountRuntime(...args: Parameters<typeof mountAlone>): MountedRuntime {
  const mounted = mountAlone(...args);
  mounted.runtime.onSurfaces(() => {});
  return mounted;
}

function drain(mounted: MountedRuntime, limit = 50): void {
  for (let frames = 0; mounted.clock.isPending && frames < limit; frames++) {
    mounted.frame();
  }
}

function of(id: string, kind: SurfaceCommand['kind']): SurfaceCommand[] {
  return commands.filter(command => command.id === id && command.kind === kind);
}

describe('ScrollSurfaces', () => {
  it('tells the page the list scrolls down only, as far as its content goes', () => {
    const { id } = list(new BehaviorSubject(10000));
    expect(of(id, 'configure').at(-1)).toMatchObject({
      gestures: 'camera',
      minScale: 1,
      maxScale: 1,
      axis: 'y',
      bounds: { width: 800, height: 10000 },
      scrollbars: true
    });
  });

  it('scrolls the list where the page puts the camera, and sends nothing back', () => {
    const { id, mounted, report, scrollY } = list(new BehaviorSubject(10000));
    const sets = of(id, 'set').length;
    report(-1234);
    drain(mounted);
    expect(scrollY()).toBe(1234);
    expect(of(id, 'set').length).toBe(sets);
  });

  it('moves the camera when the list scrolls here', () => {
    const { id, mounted, scrollY } = list(new BehaviorSubject(10000));
    mounted.runtime.wheel(400, 300, 0, 300);
    drain(mounted);
    expect(scrollY()).toBeGreaterThan(0);
    expect(of(id, 'set').at(-1)).toMatchObject({ kind: 'set', id, camera: { x: 0, y: -scrollY(), scale: 1 } });
  });

  it('scrolls the whole notch while the page reports the cameras it was sent a frame late', () => {
    // A wheel the worker takes animates the offset, a camera set each frame. The page reports each set back as
    // where it moved the camera, a frame after the worker has sent the next: an echo taken as the page's own move
    // pulled the offset back, and the scroll stood down there, 9 to 120 px into a 120 px notch (2026-12-21).
    const { id, mounted, scrollY } = list(new BehaviorSubject(10000));
    mounted.runtime.wheel(400, 300, 0, 120, undefined, undefined, -120);
    let echoed = of(id, 'set').length;
    for (let frames = 0; mounted.clock.isPending && frames < 50; frames++) {
      mounted.frame();
      const sets = of(id, 'set');
      for (const set of sets.slice(echoed, -1)) {
        if (set.kind === 'set') {
          surfaces.receive({ type: 'surfaceCamera', id, camera: set.camera, moving: true, seq: set.seq });
        }
      }
      echoed = Math.max(echoed, sets.length - 1);
    }
    expect(scrollY()).toBeCloseTo(120, 3);
  });

  it('takes a move the page made after the last camera it was sent', () => {
    const { id, mounted, scrollY } = list(new BehaviorSubject(10000));
    mounted.runtime.wheel(400, 300, 0, 300);
    drain(mounted);
    surfaces.receive({
      type: 'surfaceCamera',
      id,
      camera: { x: 0, y: -500, scale: 1 },
      moving: true,
      seq: applied(id)
    });
    drain(mounted);
    expect(scrollY()).toBe(500);
  });

  it('says a person scrolled the list when the page moved it, and not when this thread did', () => {
    const { mounted, report, byHand, scrollY } = list(new BehaviorSubject(10000));
    expect(byHand()).toBe(-Infinity);
    const before = performance.now();
    report(-240);
    drain(mounted);
    expect(scrollY()).toBe(240);
    expect(byHand()).toBeGreaterThanOrEqual(before);
  });

  it('says no person scrolled it when its content got shorter and the page went to its new end', () => {
    const rows = new BehaviorSubject(2000);
    const { mounted, report, byHand, scrollY } = list(rows);
    rows.next(1000);
    drain(mounted);
    report(-400);
    drain(mounted);
    expect([scrollY(), byHand()]).toEqual([400, -Infinity]);
    report(-300);
    expect(byHand()).toBeGreaterThan(0);
  });

  it('tells the page the new size when the content grows', () => {
    const rows = new BehaviorSubject(10000);
    const { id, mounted } = list(rows);
    rows.next(12000);
    drain(mounted);
    expect(of(id, 'configure').at(-1)).toMatchObject({ bounds: { width: 800, height: 12000 } });
  });

  it('configures once while nothing changes', () => {
    const { id, mounted, report } = list(new BehaviorSubject(10000));
    const configured = of(id, 'configure').length;
    for (let y = -10; y > -500; y -= 10) {
      report(y);
      drain(mounted);
    }
    expect(of(id, 'configure').length).toBe(configured);
  });

  it('says a list hands the wheel on from its end only where something it is in takes it', () => {
    const chained = (wrap: (view: ReturnType<typeof ScrollView>) => ReturnType<typeof Box>): unknown => {
      const id = `scroll-surface-${++ids}`;
      const view = ScrollView(
        { width: 800, height: 300, flexShrink: 0, surface: id },
        Column({ width: 800, surfaceContent: true }, Box({ width: 800, height: 3000 }))
      );
      drain(mountRuntime(Box({ width: 800, height: 600 }, wrap(view))));
      const last = of(id, 'configure').at(-1);
      return last?.kind === 'configure' ? last.chains : 'none';
    };
    expect(chained(view => Box({}, view))).toBeUndefined();
    expect(chained(view => Box({ onWheel: () => {} }, view))).toBe(true);
    const tall = (height: number) => (view: ReturnType<typeof ScrollView>) =>
      ScrollView({ width: 800, height: 600 }, Column({ width: 800 }, view, Box({ width: 800, height, flexShrink: 0 })));
    expect(chained(tall(2000))).toBe(true);
    expect(chained(tall(100))).toBeUndefined();
  });
});

describe('pageScroll', () => {
  it('makes the view a surface of its own, its rows in a column that takes its gaps and padding', () => {
    let scroller: UiNode | null = null;
    const rows = Array.from({ length: 40 }, () => Box({ width: 760, height: 100 }));
    // Attaching replays the views of the tests before: only this one's.
    commands.length = 0;
    const mounted = mountRuntime(
      Box(
        { width: 800, height: 600 },
        ScrollView(
          {
            width: 800,
            height: 600,
            pageScroll: true,
            gap: 10,
            padding: 20,
            ref: (node: UiNode | null) => (scroller = node)
          },
          ...rows
        )
      )
    );
    drain(mounted);
    const content = scroller!.firstChild!;
    expect(content.properties.get('surfaceContent')).toBe(true);
    expect(content.properties.get('gap')).toBe(10);
    expect(content.properties.get('padding')).toBe(20);
    expect(scroller!.properties.get('gap')).toBeUndefined();
    const id = commands.find(command => command.kind === 'configure')!.id;
    // 40 rows of 100 with 39 gaps of 10, and 20 above and below.
    expect(commands.filter(command => command.id === id && command.kind === 'configure').at(-1)).toMatchObject({
      bounds: { width: 800, height: 4000 + 390 + 40 }
    });
    surfaces.receive({
      type: 'surfaceCamera',
      id,
      camera: { x: 0, y: -500, scale: 1 },
      moving: true,
      seq: applied(id)
    });
    drain(mounted);
    expect(mounted.runtime['engine'].recordFor(scroller!)!.scrollY).toBe(500);
  });

  it('scrolls across to content wider than the view, as it does without pageScroll', () => {
    // The rows are in the view's content column, which is as wide as the view: measured by that column alone, a
    // row 1600 wide reached 400 and the view scrolled nowhere across. It grows too, after the view was placed.
    const wide = new BehaviorSubject(1600);
    const reach = (pageScroll: boolean) => {
      let view: UiNode | null = null;
      const mounted = mountRuntime(
        ScrollView(
          {
            width: 400,
            height: 300,
            padding: 10,
            pageScroll,
            scrollX: 1000,
            ref: (node: UiNode | null) => (view = node)
          },
          Column({ width: wide }, Box({ width: wide, height: 1000 }))
        )
      );
      drain(mounted);
      return () => {
        drain(mounted);
        const record = mounted.runtime['engine'].recordFor(view!)!;
        return [record.contentWidth, record.scrollX];
      };
    };
    const plain = reach(false);
    const paged = reach(true);
    expect(paged()).toEqual(plain());
    expect(paged()).toEqual([1620, 1000]);

    wide.next(2000);
    expect(paged()).toEqual(plain());
    expect(paged()).toEqual([2020, 1000]);
  });

  it('sizes and aligns its children by the view, as it does without pageScroll', () => {
    // A page that centres its card in a column `minHeight: percent(100)` (a sign-in page) drew it at the top: the
    // percentages resolved against the view's content column, which wraps its children, so the column was only as
    // tall as the card. The view's own alignment stays as it is without pageScroll: across it, not along it.
    const view = new BehaviorSubject(1080);
    const boxes = (pageScroll: boolean) => {
      const refs: Record<string, UiNode | null> = {};
      const ref = (name: string) => (node: UiNode | null) => (refs[name] = node);
      const mounted = mountRuntime(
        Box(
          { width: 1920, height: view },
          Box(
            { width: percent(100), height: percent(100) },
            ScrollView(
              { width: percent(100), height: percent(100), padding: 20, pageScroll },
              Column(
                { width: percent(100), minHeight: percent(100), x: 'center', y: 'center', ref: ref('page') },
                Box({ width: 450, height: 600, ref: ref('card') })
              ),
              Box({ width: percent(50), height: percent(25), ref: ref('half') })
            )
          ),
          ScrollView(
            { width: 800, height: 600, y: 'center', x: 'center', pageScroll },
            Box({ width: 200, height: 100, ref: ref('centred') })
          )
        )
      );
      return () => {
        drain(mounted);
        const engine = mounted.runtime['engine'];
        return Object.fromEntries(
          Object.entries(refs).map(([name, node]) => {
            const record = engine.recordFor(node!)!;
            return [name, [record.x, record.y, record.width, record.height]];
          })
        );
      };
    };
    const plain = boxes(false);
    const paged = boxes(true);
    expect(paged()).toEqual(plain());
    expect(paged()).toMatchObject({
      page: [20, 20, 1880, 1040],
      card: [735, 240, 450, 600],
      half: [20, 1060, 940, 260]
    });
    expect(paged()['centred']).toEqual([300, 0, 200, 100]);

    // Sized by the view still when the view changes size, with nothing in it changing.
    view.next(800);
    expect(paged()).toEqual(plain());
    expect(paged()).toMatchObject({ page: [20, 20, 1880, 760], card: [735, 100, 450, 600] });
  });

  it('keeps its id while the node lives, and gives each view one of its own', () => {
    const views = [0, 1].map(() =>
      ScrollView({ width: 400, height: 300, pageScroll: true }, Box({ width: 400, height: 1000 }))
    );
    commands.length = 0;
    const mounted = mountRuntime(Column({ width: 400, height: 600 }, ...views));
    drain(mounted);
    const ids = new Set(commands.filter(command => command.kind === 'configure').map(command => command.id));
    expect(ids.size).toBe(2);
  });
});

describe('pageScroll where the page cannot scroll it', () => {
  /** A pageScroll view around `inside`, and whether it is a surface once the frames settle. */
  function isSurface(...inside: Parameters<typeof ScrollView>[1][]): boolean {
    let scroller: UiNode | null = null;
    commands.length = 0;
    const mounted = mountRuntime(
      Box(
        { width: 800, height: 600 },
        ScrollView(
          { width: 800, height: 600, pageScroll: true, ref: (node: UiNode | null) => (scroller = node) },
          ...inside
        )
      )
    );
    drain(mounted);
    return surfaceIdOf(scroller!) !== undefined && commands.some(command => command.kind === 'configure');
  }

  const rows = () => Array.from({ length: 20 }, () => Box({ width: 800, height: 100 }));

  it('is a surface with plain rows in it', () => {
    expect(isSurface(...rows())).toBe(true);
  });

  it('is not, with a scroll box in it, which would take no wheel of its own', () => {
    expect(
      isSurface(
        ...rows(),
        ScrollView({ direction: 'horizontal', width: 800, height: 100 }, Box({ width: 3000, height: 100 }))
      )
    ).toBe(false);
  });

  it('is, with a scroll box in it that a pointer cannot reach, as in a picture of a screen', () => {
    expect(
      isSurface(
        ...rows(),
        Box(
          { width: 800, height: 100, pointerEvents: 'none' },
          ScrollView({ width: 800, height: 100 }, Box({ width: 800, height: 3000 }))
        )
      )
    ).toBe(true);
  });

  it('is, with a scroll box in it that has nowhere to scroll', () => {
    expect(isSurface(...rows(), ScrollView({ width: 800, height: 100 }, Box({ width: 800, height: 50 })))).toBe(true);
  });

  it('is not, with a box in it that hears the wheel itself', () => {
    expect(isSurface(...rows(), Box({ width: 800, height: 100, onWheel: () => {} }))).toBe(false);
  });

  it('is, with a field of one line in it, a little lower than its text, and not with one of many lines', () => {
    const field = (multiline: boolean) =>
      EditableText({ value: 'one\ntwo\nthree\nfour', multiline, width: 100, height: 8 });
    expect(isSurface(...rows(), field(false))).toBe(true);
    expect(isSurface(...rows(), field(true))).toBe(false);
  });

  it('is, with a sticky header in it, which the page holds where it sticks', () => {
    expect(isSurface(Box({ width: 800, height: 40, position: 'sticky', top: 0 }), ...rows())).toBe(true);
  });

  it('is, with a box in it stuck in a scroll box this thread scrolls, which moves with what that one draws', () => {
    expect(
      isSurface(
        ...rows(),
        ScrollView(
          { width: 800, height: 100, pageScroll: false },
          Box({ width: 800, height: 40, position: 'sticky', top: 0 }),
          Box({ width: 800, height: 50 })
        )
      )
    ).toBe(true);
  });

  it('is, with a scroll box in it whose content passes it by a rounding error, which the wheel leaves alone', () => {
    expect(
      isSurface(
        ...rows(),
        ScrollView(
          { direction: 'horizontal', width: 800, height: 72.8 },
          Box({ width: 400, height: 72.80000000000001 })
        )
      )
    ).toBe(true);
  });

  it('is not, in the content of a surface with an id of its own, as on a board', () => {
    let scroller: UiNode | null = null;
    commands.length = 0;
    const mounted = mountRuntime(
      Box(
        { width: 800, height: 600, surface: 'board' },
        Column(
          { width: 800, surfaceContent: true },
          ScrollView(
            { width: 400, height: 300, pageScroll: true, ref: (node: UiNode | null) => (scroller = node) },
            ...rows()
          )
        )
      )
    );
    drain(mounted);
    expect(surfaceIdOf(scroller!)).toBeUndefined();
  });

  it('is not, in the content of another the page scrolls, whose tiles draw it', () => {
    let outer: UiNode | null = null;
    let inner: UiNode | null = null;
    const mounted = mountRuntime(
      Box(
        { width: 800, height: 600 },
        ScrollView(
          { width: 800, height: 600, pageScroll: true, ref: (node: UiNode | null) => (outer = node) },
          ScrollView(
            {
              direction: 'horizontal',
              width: 800,
              height: 50,
              pageScroll: true,
              pointerEvents: 'none',
              ref: (node: UiNode | null) => (inner = node)
            },
            Box({ width: 1600, height: 50 })
          ),
          Box({ width: 800, height: 2000 })
        )
      )
    );
    drain(mounted);
    expect(surfaceIdOf(outer!)).toBeDefined();
    expect(surfaceIdOf(inner!)).toBeUndefined();
  });

  /** A list in a box with a transform, as a frame scaled to fit a stage: its scroll view, mounted. */
  function underTransform(frame: Parameters<typeof transform>[0], rasterize = false) {
    let scroller: UiNode | null = null;
    commands.length = 0;
    const mounted = mountRuntime(
      Box(
        {
          width: 800,
          height: 600,
          transform: transform(frame),
          ...(rasterize ? { rasterize } : {})
        },
        ScrollView(
          { width: 400, height: 300, pageScroll: true, ref: (node: UiNode | null) => (scroller = node) },
          Box({ width: 400, height: 1000 })
        )
      )
    );
    drain(mounted);
    return { mounted, scroller: scroller! };
  }

  it('is, under a box scaled the same both ways, its camera at that scale, as a frame scaled to fit a stage', () => {
    const { mounted, scroller } = underTransform({ scaleX: 0.5, scaleY: 0.5 });
    const id = surfaceIdOf(scroller)!;
    expect(id).toBeDefined();
    expect(commands.filter(command => command.kind === 'configure').at(-1)).toMatchObject({
      minScale: 0.5,
      maxScale: 0.5,
      bounds: { width: 400, height: 1000 }
    });
    // The page pans 50 CSS pixels: 100 of the view's own.
    surfaces.receive({
      type: 'surfaceCamera',
      id,
      camera: { x: 0, y: -50, scale: 0.5 },
      moving: true,
      seq: applied(id)
    });
    drain(mounted);
    expect(mounted.runtime['engine'].recordFor(scroller)!.scrollY).toBe(100);
    // Scrolled here, it moves the camera by as many CSS pixels as the scale makes of it.
    commands.length = 0;
    scroller.setProperty('scrollY', 300);
    mounted.runtime['graph'].markDirty(scroller, DirtyFlags.Transform);
    drain(mounted);
    expect(commands.filter(command => command.kind === 'set').at(-1)).toMatchObject({
      camera: { x: 0, y: -150, scale: 0.5 }
    });
  });

  it('is not, in a box drawn as a picture, as a frame drawn small, whose picture is kept after it is gone', () => {
    expect(surfaceIdOf(underTransform({ scaleX: 0.5, scaleY: 0.5 }, true).scroller)).toBeUndefined();
  });

  it('is not, under a box turned, or scaled one way more than the other, which the page would not follow', () => {
    expect(surfaceIdOf(underTransform({ rotation: 0.1 }).scroller)).toBeUndefined();
    expect(surfaceIdOf(underTransform({ scaleX: 0.5, scaleY: 0.4 }).scroller)).toBeUndefined();
  });

  it('is not, in a runtime no page shows, as a picture drawn off screen, until a page shows it', () => {
    let scroller: UiNode | null = null;
    const mounted = mountAlone(
      Box(
        { width: 800, height: 600 },
        ScrollView(
          { width: 800, height: 600, pageScroll: true, ref: (node: UiNode | null) => (scroller = node) },
          Box({ width: 800, height: 2000 })
        )
      )
    );
    drain(mounted);
    expect(surfaceIdOf(scroller!)).toBeUndefined();
    mounted.runtime.onSurfaces(() => {});
    drain(mounted);
    expect(surfaceIdOf(scroller!)).toBeDefined();
    mounted.runtime.onSurfaces(null);
    drain(mounted);
    expect(surfaceIdOf(scroller!)).toBeUndefined();
  });

  it('is a surface, bounded to its box, when its rows fit: a pinch over it zooms nothing', () => {
    expect(isSurface(Box({ width: 800, height: 100 }))).toBe(true);
    expect(commands.filter(command => command.kind === 'configure').at(-1)).toMatchObject({
      minScale: 1,
      maxScale: 1,
      bounds: { width: 800, height: 600 }
    });
  });
});

describe('pageScroll over what is painted under it', () => {
  // The page cuts a surface's box out of the canvas and fills it with one colour, so a view drawn over a photo (a
  // sign-in screen's scrolling card) showed the page's flat colour where the photo was (2026-12-21).
  function scrollerIn(build: (view: ReturnType<typeof ScrollView>) => ReturnType<typeof Box>): UiNode {
    let scroller: UiNode | null = null;
    const view = ScrollView(
      {
        position: 'absolute',
        top: 0,
        left: 0,
        width: percent(100),
        height: percent(100),
        pageScroll: true,
        ref: (node: UiNode | null) => (scroller = node)
      },
      Box({ width: 800, height: 2000 })
    );
    drain(mountRuntime(build(view)));
    return scroller!;
  }

  const photo = () =>
    Box({
      position: 'absolute',
      top: 0,
      left: 0,
      width: percent(100),
      height: percent(100),
      backgroundColor: '#3a6'
    });

  it('is not, over a box painted before it, which the page would cut away', () => {
    const scroller = scrollerIn(view =>
      Box(
        {
          width: 800,
          height: 600,
          position: 'relative',
          backgroundColor: '#222'
        },
        photo(),
        view
      )
    );
    expect(surfaceIdOf(scroller)).toBeUndefined();
  });

  it('is not, over a box painted before the box that holds it', () => {
    const scroller = scrollerIn(view =>
      Box(
        { width: 800, height: 600, position: 'relative' },
        photo(),
        Box({ position: 'absolute', top: 0, left: 0, width: 800, height: 600 }, view)
      )
    );
    expect(surfaceIdOf(scroller)).toBeUndefined();
  });

  it('is not, over a box painted before a scroll box that has scrolled it there', () => {
    let scroller: UiNode | null = null;
    let outer: UiNode | null = null;
    const offset = new BehaviorSubject(0);
    const mounted = mountRuntime(
      Box(
        { width: 800, height: 600, position: 'relative' },
        Box({
          position: 'absolute',
          top: 0,
          left: 0,
          width: 800,
          height: 300,
          backgroundColor: '#3a6'
        }),
        ScrollView(
          {
            position: 'absolute',
            top: 0,
            left: 0,
            width: 800,
            height: 600,
            pageScroll: false,
            scrollY: offset,
            ref: (node: UiNode | null) => (outer = node)
          },
          Box({ width: 800, height: 600 }),
          ScrollView(
            {
              width: 800,
              height: 600,
              pageScroll: true,
              ref: (node: UiNode | null) => (scroller = node)
            },
            Box({ width: 800, height: 2000 })
          )
        )
      )
    );
    drain(mounted);
    expect(surfaceIdOf(scroller!)).toBeDefined();
    offset.next(600);
    drain(mounted);
    expect(mounted.runtime['engine'].recordFor(outer!)!.scrollY).toBe(600);
    expect(surfaceIdOf(scroller!)).toBeUndefined();
  });

  it('is, over a box painted after it, or beside it, which the page leaves alone', () => {
    const after = scrollerIn(view =>
      Box(
        {
          width: 800,
          height: 600,
          position: 'relative',
          backgroundColor: '#222'
        },
        view,
        photo()
      )
    );
    expect(surfaceIdOf(after)).toBeDefined();
    const beside = scrollerIn(view =>
      Box(
        { width: 1600, height: 600, position: 'relative' },
        Box({
          position: 'absolute',
          top: 0,
          left: 800,
          width: 800,
          height: 600,
          backgroundColor: '#3a6'
        }),
        Box({ position: 'absolute', top: 0, left: 0, width: 800, height: 600 }, view)
      )
    );
    expect(surfaceIdOf(beside)).toBeDefined();
  });

  it('is, over a box hidden behind an opaque background of its own, which the page fills with that', () => {
    let scroller: UiNode | null = null;
    drain(
      mountRuntime(
        Box(
          { width: 800, height: 600, position: 'relative' },
          photo(),
          ScrollView(
            {
              position: 'absolute',
              top: 0,
              left: 0,
              width: 800,
              height: 600,
              backgroundColor: '#fff',
              pageScroll: true,
              ref: (node: UiNode | null) => (scroller = node)
            },
            Box({ width: 800, height: 2000 })
          )
        )
      )
    );
    expect(surfaceIdOf(scroller!)).toBeDefined();
  });

  it('is, over a box behind an opaque background between them, which hides that box anyway', () => {
    const scroller = scrollerIn(view =>
      Box(
        { width: 800, height: 600, position: 'relative' },
        photo(),
        Box(
          {
            position: 'absolute',
            top: 0,
            left: 0,
            width: 800,
            height: 600,
            backgroundColor: '#fff'
          },
          view
        )
      )
    );
    expect(surfaceIdOf(scroller)).toBeDefined();
  });
});

describe('pageScroll when what is in it changes', () => {
  /**
   * A pageScroll view whose rows gain a scroll box with room to scroll, and
   * lose it, and whether it was a surface as each frame drew it.
   */
  function changing() {
    const withBox = new BehaviorSubject(false);
    let scroller: UiNode | null = null;
    const mounted = mountRuntime(
      Box(
        { width: 800, height: 600 },
        ScrollView(
          { width: 800, height: 600, pageScroll: true, ref: (node: UiNode | null) => (scroller = node) },
          Column(
            { width: 800 },
            ...Array.from({ length: 20 }, () => Box({ width: 800, height: 100 })),
            withBox.pipe(
              map(on =>
                on
                  ? [
                      ScrollView(
                        { direction: 'horizontal', width: 800, height: 100 },
                        Box({ width: 3000, height: 100 })
                      )
                    ]
                  : []
              )
            )
          )
        )
      )
    );
    drain(mounted);
    const drawnAs: boolean[] = [];
    const renderer = mounted.runtime['renderer'];
    const render = renderer.render.bind(renderer);
    vi.spyOn(renderer, 'render').mockImplementation((...args: Parameters<typeof render>) => {
      drawnAs.push(surfaceIdOf(scroller!) !== undefined);
      return render(...args);
    });
    return {
      put: (on: boolean) => {
        drawnAs.length = 0;
        withBox.next(on);
        drain(mounted);
        return drawnAs;
      }
    };
  }

  // Decided after the frame was drawn, the frame that brought the scroll box in left the view's box to the page, and
  // the page dropped the view with it: the page showed what was under the view until the next frame drew it.
  it('draws the frame that brings a scroll box in with the view drawn here', () => {
    const view = changing();
    expect(view.put(true)[0]).toBe(false);
  });

  it('draws the frame that takes it out with the view left to the page', () => {
    const view = changing();
    view.put(true);
    expect(view.put(false)[0]).toBe(true);
  });
});

describe('pageScroll along a row, and by default', () => {
  afterEach(() => pageScrollByDefault(true));

  it('scrolls a row sideways as far as its content goes', () => {
    commands.length = 0;
    const mounted = mountRuntime(
      Box(
        { width: 800, height: 600 },
        ScrollView(
          { direction: 'horizontal', width: 400, height: 100, gap: 10, pageScroll: true },
          Box({ width: 3000, height: 100 }),
          Box({ width: 50, height: 100 })
        )
      )
    );
    drain(mounted);
    expect(commands.filter(command => command.kind === 'configure').at(-1)).toMatchObject({
      axis: 'x',
      bounds: { width: 3060, height: 100 }
    });
  });

  /** The scroll views of a mounted tree, in document order, as built. */
  function scrollViews(mounted: MountedRuntime): UiNode[] {
    const found: UiNode[] = [];
    const visit = (node: UiNode): void => {
      if (node.type === UiNodeType.ScrollView) {
        found.push(node);
      }
      for (let child = node.firstChild; child !== null; child = child.nextSibling) {
        visit(child);
      }
    };
    visit(mounted.runtime.debugRoot());
    return found;
  }

  const paged = (view: UiNode): boolean => view.properties.get('surface') === true;

  it('page-scrolls every scroll view by default, but one that says no', () => {
    const mounted = mountRuntime(
      Column(
        {},
        ScrollView({ width: 400, height: 300 }, Box({ width: 400, height: 1000 })),
        ScrollView({ width: 400, height: 300, pageScroll: false }, Box({ width: 400, height: 1000 }))
      )
    );
    expect(scrollViews(mounted).map(paged)).toEqual([true, false]);
  });

  it('page-scrolls none under a pageScrollDefault of false, unless one, or a nearer default, says so', () => {
    const mounted = mountRuntime(
      Column(
        { pageScrollDefault: false },
        ScrollView({ width: 400, height: 300 }, Box({ height: 1000 })),
        ScrollView({ width: 400, height: 300, pageScroll: true }, Box({ height: 1000 })),
        Column({ pageScrollDefault: true }, ScrollView({ width: 400, height: 300 }, Box({ height: 1000 })))
      )
    );
    expect(scrollViews(mounted).map(paged)).toEqual([false, true, true]);
  });

  it('page-scrolls none, with pageScrollByDefault off, that says nothing', () => {
    pageScrollByDefault(false);
    const mounted = mountRuntime(
      Column(
        {},
        ScrollView({ width: 400, height: 300 }, Box({ height: 1000 })),
        Column({ pageScrollDefault: true }, ScrollView({ width: 400, height: 300 }, Box({ height: 1000 })))
      )
    );
    expect(scrollViews(mounted).map(paged)).toEqual([false, true]);
  });

  it('decides a view a component builds later by the default above the component', () => {
    const shown = new BehaviorSubject(false);
    const Late = () =>
      shown.pipe(map(on => (on ? [ScrollView({ width: 400, height: 300 }, Box({ height: 1000 }))] : [])));
    const mounted = mountRuntime(Column({ pageScrollDefault: false }, Column({}, Late())));
    shown.next(true);
    mounted.frame();
    expect(scrollViews(mounted).map(paged)).toEqual([false]);
  });

  it("leaves out the box that holds a view's children, wherever the tree is shown", () => {
    const mounted = mountRuntime(
      Box(
        { width: 800, height: 600 },
        ScrollView({ width: 400, height: 300 }, Box({ width: 400, height: 1000, label: 'tall' }))
      )
    );
    mounted.frame();
    const [view] = scrollViews(mounted);
    const box = view!.firstChild!;
    const tall = box.firstChild!;
    expect(isImplicitNode(box)).toBe(true);
    expect(shownChildren(view!)).toEqual([tall]);
    expect(shownParent(tall)).toBe(view);

    const inspection = mounted.runtime.services.get(InspectionService);
    const hits = inspection.nodesAt(10, 10);
    expect(hits).toContain(tall);
    expect(hits).not.toContain(box);

    const listed = (node: { id: string; children: readonly unknown[] }): string[] => [
      node.id,
      ...(node.children as { id: string; children: readonly unknown[] }[]).flatMap(listed)
    ];
    const ids = listed(mounted.runtime.snapshotTree().root);
    expect(ids).toContain(tall.id);
    expect(ids).not.toContain(box.id);
  });
});
