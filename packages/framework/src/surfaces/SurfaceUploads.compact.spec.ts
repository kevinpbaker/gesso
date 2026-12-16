import { describe, expect, it } from 'vitest';

import { SurfaceUploads, type SurfaceChange } from './SurfaceUploads';

/** Pixels named by a label, closed or not: what the page would upload, and what compacting lets go of. */
interface Pixels {
  readonly label: string;
  readonly width: number;
  readonly height: number;
  closed: boolean;
  close(): void;
}

function pixels(label: string, width = 8, height = 8): Pixels {
  return {
    label,
    width,
    height,
    closed: false,
    close() {
      this.closed = true;
    }
  };
}

function change(id: number, extra: Partial<Omit<SurfaceChange, 'bitmap'>> & { bitmap?: Pixels } = {}): SurfaceChange {
  return { id, surface: 'board', ...extra } as unknown as SurfaceChange;
}

/** Everything waiting, applied at once, as the page does once it is shown again and frames go on. */
function drainAll(uploads: SurfaceUploads): (SurfaceChange | number)[] {
  const applied: (SurfaceChange | number)[] = [];
  while (uploads.pending) {
    uploads.drain(next => applied.push(next), Infinity);
  }
  return applied;
}

/** A layer as the page holds it (SurfaceHost's `change`, `band` and `drop`), its pixels as what shows at each point. */
interface Held {
  tier: string;
  opacity: number;
  clip: string | null;
  order: number;
  hidden: boolean;
  place: string | null;
  pixels: Map<string, string>;
  pending: { pixels: Map<string, string>; place: string | null } | null;
}

/** The points a picture covers, labelled, at `x`, `y`. */
function paint(into: Map<string, string>, from: Pixels, x: number, y: number): void {
  for (let dy = 0; dy < from.height; dy++) {
    for (let dx = 0; dx < from.width; dx++) {
      into.set(`${x + dx},${y + dy}`, from.label);
    }
  }
}

function apply(layers: Map<number, Held>, next: SurfaceChange | number): void {
  if (typeof next === 'number') {
    layers.delete(next);
    return;
  }
  let layer = layers.get(next.id);
  if (layer === undefined) {
    layer = {
      tier: next.live === true ? 'live' : next.floor === true ? 'floor' : next.overlay === true ? 'tile' : 'layer',
      opacity: 1,
      clip: null,
      order: 0,
      hidden: false,
      place: null,
      pixels: new Map(),
      pending: null
    };
    layers.set(next.id, layer);
  }
  if (next.opacity !== undefined) {
    layer.opacity = next.opacity;
  }
  if (next.clip !== undefined) {
    layer.clip = next.clip === null ? null : `${next.clip.x},${next.clip.y},${next.clip.width},${next.clip.height}`;
  }
  if (next.order !== undefined) {
    layer.order = next.order;
  }
  const bitmap = next.bitmap as unknown as Pixels | undefined;
  if (bitmap?.closed === true) {
    throw new Error(`pixels ${bitmap.label} applied after they were closed`);
  }
  if (next.band !== undefined) {
    if (next.band.y === 0) {
      layer.pending = {
        pixels: new Map(),
        place: next.x === undefined ? null : `${next.x},${next.y},${next.width},${next.height}`
      };
    }
    if (layer.pending === null) {
      return;
    }
    paint(layer.pending.pixels, bitmap!, 0, next.band.y);
    if (next.band.last) {
      layer.pixels = layer.pending.pixels;
      if (layer.pending.place !== null) {
        layer.place = layer.pending.place;
        layer.hidden = false;
      }
      layer.pending = null;
    }
    return;
  }
  if (layer.pending !== null && next.region === undefined) {
    layer.pending = null;
  }
  if (next.hidden === true) {
    layer.hidden = true;
  } else if (next.x !== undefined) {
    layer.place = `${next.x},${next.y},${next.width},${next.height}`;
    layer.hidden = false;
  }
  if (next.empty === true) {
    layer.pixels = new Map();
  }
  if (bitmap !== undefined) {
    if (next.region === undefined) {
      layer.pixels = new Map();
      paint(layer.pixels, bitmap, 0, 0);
    } else {
      paint(layer.pending?.pixels ?? layer.pixels, bitmap, next.region.x, next.region.y);
    }
  }
}

/** What the page holds once it has applied all of `applied`. */
function held(applied: readonly (SurfaceChange | number)[]): string {
  const layers = new Map<number, Held>();
  for (const next of applied) {
    apply(layers, next);
  }
  return JSON.stringify(
    [...layers.entries()]
      .sort(([a], [b]) => a - b)
      .map(([id, layer]) => [
        id,
        layer.tier,
        layer.opacity,
        layer.clip,
        layer.order,
        layer.hidden,
        layer.place,
        [...layer.pixels.entries()].sort(),
        layer.pending === null ? null : [...layer.pending.pixels.entries()].sort()
      ])
  );
}

/** A small seeded random: the same changes on every run. */
function random(seed: number): () => number {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
}

/** Changes as a worker sends them for a few layers and tiles: whole pixels, regions, runs of bands, places, drops. */
function changesFrom(
  next: () => number,
  count: number
): ((uploads: SurfaceUploads, sent: (SurfaceChange | number)[]) => void)[] {
  const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)]!;
  const steps: ((uploads: SurfaceUploads, sent: (SurfaceChange | number)[]) => void)[] = [];
  const send = (uploads: SurfaceUploads, sent: (SurfaceChange | number)[], made: SurfaceChange | number) => {
    sent.push(made);
    if (typeof made === 'number') {
      uploads.drop(made);
    } else {
      uploads.change(made);
    }
  };
  const alive = new Set<number>();
  for (let step = 0; step < count; step++) {
    const id = pick([1, 2, 3, 4]);
    const tier = id === 4 ? { overlay: true } : id === 3 ? { floor: true } : {};
    // A drop only of a layer the worker sent and has not dropped yet, as the worker does.
    const kind = pick([
      'whole',
      'whole',
      'region',
      'region',
      'place',
      'opacity',
      'clip',
      'order',
      'hide',
      'bands',
      'bandsCut',
      // A tile painted clear: a place and no pixels.
      ...(id === 4 ? ['clear', 'clear'] : []),
      ...(alive.has(id) ? ['drop'] : [])
    ]);
    if (kind === 'drop') {
      alive.delete(id);
    } else {
      alive.add(id);
    }
    const size = pick([1, 2, 4]);
    const at = { x: pick([0, 2, 4]), y: pick([0, 2, 4]) };
    const place = { x: pick([0, 10]), y: pick([0, 10]), width: 8, height: 8 };
    const opacity = pick([0.5, 1]);
    const clip = pick([null, { x: 0, y: 0, width: 4, height: 8 }, { x: 2, y: 2, width: 4, height: 4 }]);
    const order = pick([0, 1, 2]);
    // A run's second band carries a clip and a rank, sometimes: a band let go of keeps them.
    const bandAbove = next() < 0.5;
    const bandPlace = pick([{}, { x: 20, y: 20, width: 8, height: 8 }]);
    const bands = kind === 'bands' ? 3 : pick([1, 2]);
    steps.push((uploads, sent) => {
      let made = 0;
      const name = () => `p${step}.${made++}`;
      if (kind === 'whole') {
        send(uploads, sent, change(id, { ...tier, bitmap: pixels(name()) }));
      } else if (kind === 'region') {
        send(uploads, sent, change(id, { ...tier, bitmap: pixels(name(), size, size), region: at }));
      } else if (kind === 'place') {
        send(uploads, sent, change(id, { ...tier, ...place }));
      } else if (kind === 'opacity') {
        send(uploads, sent, change(id, { ...tier, opacity }));
      } else if (kind === 'clip') {
        send(uploads, sent, change(id, { ...tier, clip }));
      } else if (kind === 'order') {
        send(uploads, sent, change(id, { ...tier, order }));
      } else if (kind === 'clear') {
        send(uploads, sent, change(id, { ...tier, ...place, empty: true }));
      } else if (kind === 'hide') {
        send(uploads, sent, change(id, { ...tier, hidden: true }));
      } else if (kind === 'bands' || kind === 'bandsCut') {
        for (let band = 0; band < bands; band++) {
          const last = kind === 'bands' && band === bands - 1;
          send(
            uploads,
            sent,
            change(id, {
              ...tier,
              ...(band === 0 ? bandPlace : {}),
              ...(band === 1 && bandAbove ? { clip, order } : {}),
              bitmap: pixels(name(), 8, 2),
              band: { y: band * 2, width: 8, height: 6, last }
            })
          );
        }
      } else {
        send(uploads, sent, id);
      }
      uploads.endUpdate();
    });
  }
  return steps;
}

describe('SurfaceUploads, compacted while nothing drains (a hidden page)', () => {
  it('keeps only the newest whole pixels of a layer, and closes the rest', () => {
    const uploads = new SurfaceUploads();
    const sent: Pixels[] = [];
    for (let at = 0; at < 1000; at++) {
      const made = pixels(`p${at}`);
      sent.push(made);
      uploads.change(change(1, { bitmap: made }));
      uploads.endUpdate();
    }
    const applied = drainAll(uploads);
    expect(applied.length).toBeLessThan(300);
    expect(sent.filter(made => !made.closed).length).toBeLessThan(300);
    expect(held(applied)).toBe(held([change(1, { bitmap: pixels('p999') })]));
  });

  it('never compacts what a frame or two takes', () => {
    const uploads = new SurfaceUploads();
    const sent: Pixels[] = [];
    for (let at = 0; at < 100; at++) {
      const made = pixels(`p${at}`);
      sent.push(made);
      uploads.change(change(1, { bitmap: made }));
      uploads.endUpdate();
    }
    expect(drainAll(uploads)).toHaveLength(100);
    expect(sent.some(made => made.closed)).toBe(false);
  });

  it('keeps a tile painted clear clear, and the pixels that fill it again', () => {
    const uploads = new SurfaceUploads();
    const first = pixels('first');
    const again = pixels('again');
    const place = { x: 0, y: 0, width: 8, height: 8, overlay: true };
    const sent = [
      change(4, { ...place, bitmap: first }),
      change(4, { ...place, empty: true }),
      change(4, { ...place, bitmap: again }),
      change(5, { ...place, bitmap: pixels('other') }),
      change(5, { ...place, empty: true })
    ];
    const expected = held(sent);
    for (const made of sent) {
      uploads.change(made);
      uploads.endUpdate();
    }
    // Pushed past what is never compacted, by changes of a layer of its own.
    for (let at = 0; at < 300; at++) {
      uploads.change(change(9, { bitmap: pixels(`p${at}`) }));
      uploads.endUpdate();
    }
    const applied = drainAll(uploads).filter(next => typeof next === 'number' || next.id !== 9);
    expect(held(applied)).toBe(expected);
    // The pixels cleared before they were shown are let go of; the clear that came after the newest is kept.
    expect(first.closed).toBe(true);
    expect(again.closed).toBe(false);
    expect(applied.some(next => typeof next !== 'number' && next.id === 5 && next.empty === true)).toBe(true);
  });

  it('keeps the place a replaced change gave its layer', () => {
    const uploads = new SurfaceUploads();
    uploads.change(change(1, { bitmap: pixels('first'), x: 5, y: 6, width: 8, height: 8, overlay: true }));
    uploads.endUpdate();
    for (let at = 0; at < 400; at++) {
      uploads.change(change(1, { bitmap: pixels(`p${at}`) }));
      uploads.endUpdate();
    }
    const applied = drainAll(uploads);
    expect(held(applied)).toBe(
      held([change(1, { x: 5, y: 6, width: 8, height: 8, overlay: true }), change(1, { bitmap: pixels('p399') })])
    );
  });

  it('keeps a run of bands not yet whole, and lets one that is replace what came before', () => {
    const uploads = new SurfaceUploads();
    const before = pixels('before');
    uploads.change(change(1, { bitmap: before }));
    for (let at = 0; at < 400; at++) {
      uploads.change(change(2, { bitmap: pixels(`filler${at}`) }));
    }
    uploads.change(change(1, { bitmap: pixels('a'), band: { y: 0, width: 8, height: 4, last: false } }));
    uploads.change(change(1, { bitmap: pixels('b'), band: { y: 2, width: 8, height: 4, last: true } }));
    const cut = pixels('cut');
    uploads.change(change(1, { bitmap: cut, band: { y: 0, width: 8, height: 4, last: false } }));
    uploads.endUpdate();
    expect(before.closed).toBe(true);
    expect(cut.closed).toBe(false);
  });

  it('lets go of a region a later region covers, and keeps one it does not', () => {
    const uploads = new SurfaceUploads();
    uploads.change(change(1, { bitmap: pixels('base') }));
    const covered = pixels('covered', 2, 2);
    const apart = pixels('apart', 2, 2);
    uploads.change(change(1, { bitmap: covered, region: { x: 1, y: 1 } }));
    uploads.change(change(1, { bitmap: apart, region: { x: 6, y: 6 } }));
    for (let at = 0; at < 400; at++) {
      uploads.change(change(1, { bitmap: pixels(`clock${at}`, 4, 4), region: { x: 0, y: 0 } }));
      uploads.endUpdate();
    }
    expect(covered.closed).toBe(true);
    expect(apart.closed).toBe(false);
  });

  it('keeps every drop, and the tier of a layer made again after one', () => {
    const uploads = new SurfaceUploads();
    for (let at = 0; at < 300; at++) {
      uploads.change(change(1, { bitmap: pixels(`old${at}`), overlay: true }));
    }
    uploads.drop(1);
    uploads.change(change(1, { bitmap: pixels('new'), floor: true }));
    for (let at = 0; at < 300; at++) {
      uploads.change(change(1, { bitmap: pixels(`new${at}`) }));
    }
    uploads.endUpdate();
    const applied = drainAll(uploads);
    expect(applied).toContain(1);
    expect(held(applied)).toBe(
      held([change(1, { bitmap: pixels('x'), overlay: true }), 1, change(1, { floor: true, bitmap: pixels('new299') })])
    );
  });

  it('keeps a change that ends a run of bands when a region comes after it', () => {
    const sent: (SurfaceChange | number)[] = [];
    const through = (uploads: SurfaceUploads) => {
      sent.length = 0;
      const send = (made: SurfaceChange) => {
        sent.push(made);
        uploads.change(made);
        uploads.endUpdate();
      };
      // A run cut short, a change that ends it, a region that goes into the layer's pixels then, the same change again.
      send(change(1, { bitmap: pixels('run', 8, 2), band: { y: 0, width: 8, height: 6, last: false } }));
      send(change(1, { hidden: true }));
      send(change(1, { bitmap: pixels('part', 2, 2), region: { x: 2, y: 0 } }));
      send(change(1, { hidden: true }));
      return drainAll(uploads);
    };
    expect(held(through(new SurfaceUploads(1)))).toBe(held(through(new SurfaceUploads(Infinity))));
  });

  for (const seed of Array.from({ length: 30 }, (_, at) => at + 1)) {
    it(`leaves every layer as the whole queue would (changes ${seed})`, () => {
      const steps = changesFrom(random(seed), 2500);
      /** The changes through a queue, some applied first, as frames did before the page was hidden, then the rest. */
      const through = (uploads: SurfaceUploads): { sent: number; applied: (SurfaceChange | number)[] } => {
        const sent: (SurfaceChange | number)[] = [];
        const applied: (SurfaceChange | number)[] = [];
        steps.forEach((step, index) => {
          step(uploads, sent);
          if (index === 40 || index === 900 || index === 1700) {
            uploads.drain(made => applied.push(made), 0);
          }
        });
        applied.push(...drainAll(uploads));
        return { sent: sent.length, applied };
      };
      const whole = through(new SurfaceUploads(Infinity));
      // A low bar, so the queue is compacted to its end before it drains.
      const compact = through(new SurfaceUploads(16));
      expect(whole.applied).toHaveLength(whole.sent);
      expect(compact.applied.length).toBeLessThan(compact.sent / 2);
      expect(held(compact.applied)).toBe(held(whole.applied));
    });
  }
});
