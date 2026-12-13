import { describe, expect, it } from 'vitest';

import { LIST_HEIGHT, LIST_ROW, LIST_STEPS, LIST_WIDTH, ListScene } from '../ChildIndexScene';
import { ChildIndex, indexRange } from '../ChildIndex';
import { buildRenderList, createTextCache, type RenderList } from './WebGPURenderData';

const WIDTH = LIST_WIDTH;
const HEIGHT = LIST_HEIGHT;
const ROW = LIST_ROW;
const DPR = 2;

/**
 * The list scene drawn frame after frame twice: once by a build that
 * keeps a child index (`ChildIndex`) and once without. Every list the
 * first builds must be the list the second builds, float for float.
 */
class Harness extends ListScene {
  readonly index = new ChildIndex();
  private readonly kept = createTextCache();
  private readonly fresh = createTextCache();

  /** One frame: laid out, then built both ways, whole or culled to `cull`. Returns the first difference. */
  frame(cull?: { x: number; y: number; width: number; height: number }, reported = true): string | null {
    const collected = this.layoutFrame();
    this.index.observe(
      reported ? { frame: collected, geometryVersion: this.engine.geometryVersion } : undefined,
      this.engine
    );
    const partial = cull === undefined ? null : { cull, lifted: [] };
    const build = (text: ReturnType<typeof createTextCache>, index: ChildIndex | null): RenderList => {
      text.atlas.beginFrame();
      return buildRenderList(this.app, this.engine, this.measurer, WIDTH, HEIGHT, DPR, 0, [], text, partial, index);
    };
    return difference(build(this.kept, this.index), build(this.fresh, null));
  }
}

function difference(a: RenderList, b: RenderList): string | null {
  const floats = (name: string, x: Float32Array, y: Float32Array): string | null => {
    if (x.length !== y.length) {
      return `${name}: ${x.length} floats against ${y.length}`;
    }
    for (let k = 0; k < x.length; k++) {
      if (!Object.is(x[k], y[k])) {
        return `${name}[${k}]: ${x[k]} against ${y[k]}`;
      }
    }
    return null;
  };
  const found =
    floats('instanceData', a.instanceData, b.instanceData) ??
    floats('texturedData', a.texturedData, b.texturedData) ??
    floats('clipData', a.clipData, b.clipData) ??
    floats('gradientData', a.gradientData, b.gradientData);
  if (found !== null) {
    return found;
  }
  const commands = (list: RenderList): string => JSON.stringify(list.commands);
  if (commands(a) !== commands(b)) {
    return `commands: ${commands(a)} against ${commands(b)}`;
  }
  const runs = (list: RenderList): string => JSON.stringify(list.textRuns);
  return runs(a) === runs(b) ? null : `text runs: ${runs(a)} against ${runs(b)}`;
}

describe('ChildIndex in a WebGPU build', () => {
  it('builds the list a walk of every child builds, frame after frame', () => {
    const h = new Harness(60);
    expect(h.frame()).toBeNull();
    for (const [step, change] of LIST_STEPS) {
      change(h);
      expect(h.frame(), step).toBeNull();
    }
    expect(h.index.skipped).toBeGreaterThan(0);
  });

  it('builds a frame culled to its damage the same', () => {
    const h = new Harness(60);
    expect(h.frame()).toBeNull();
    for (let i = 0; i < 6; i++) {
      h.set(h.rows[i % 4]!, 'backgroundColor', i % 2 === 0 ? '#f3efe8' : '#ffffff');
      const top = (i % 4) * ROW - 8;
      expect(h.frame({ x: 0, y: Math.max(0, top), width: WIDTH, height: ROW + 16 }), `frame ${i}`).toBeNull();
      h.set(h.list, 'scrollY', 2 * i);
      expect(h.frame(), `scrolled ${i}`).toBeNull();
    }
  });

  it('skips the rows off screen', () => {
    const h = new Harness(60);
    h.frame();
    const before = h.index.skipped;
    h.set(h.rows[2]!, 'backgroundColor', '#f3efe8');
    expect(h.frame()).toBeNull();
    // 300 px of 40 px rows: rows 0 to 7 reach the screen.
    expect(h.index.skipped - before).toBe(52);
  });

  it('drops an index whose child grew a shadow, though no box was written', () => {
    const h = new Harness(60);
    h.set(h.list, 'scrollY', 200);
    h.frame();
    const shadow = [{ offsetX: 0, offsetY: 120, blurRadius: 0, spreadRadius: 0, color: '#000' }];
    // Row 1 ends above the screen; its shadow reaches down onto it.
    h.set(h.rows[1]!, 'boxShadows', shadow);
    expect(h.frame()).toBeNull();
  });

  it('uses no index on a frame that did not report its changes', () => {
    const h = new Harness(60);
    h.frame();
    const before = h.index.skipped;
    h.set(h.rows[1]!, 'boxShadows', [{ offsetX: 0, offsetY: 400, blurRadius: 0, spreadRadius: 0, color: '#000' }]);
    expect(h.frame(undefined, false)).toBeNull();
    expect(h.index.skipped).toBe(before);
  });

  it('finds the children of a sorted list that reach a band', () => {
    const h = new Harness(60);
    const index = h.index.indexFor(h.content, null, h.engine)!;
    expect(index.children).toHaveLength(60);
    expect(indexRange(index, 0, 1)).toEqual([0, 1]);
    expect(indexRange(index, ROW * 10 + 1, ROW)).toEqual([10, 12]);
    expect(indexRange(index, ROW * 10, ROW)).toEqual([10, 11]);
    expect(indexRange(index, ROW * 100, ROW)).toEqual([60, 60]);
  });

  it('gives no index to a list with a sticky child', () => {
    const h = new Harness(60);
    h.set(h.rows[3]!, 'position', 'sticky');
    h.set(h.rows[3]!, 'top', 0);
    h.frame();
    expect(h.index.indexFor(h.content, null, h.engine)).toBeNull();
    h.set(h.list, 'scrollY', 400);
    expect(h.frame()).toBeNull();
  });
});
