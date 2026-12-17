import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

import { describe, expect, it } from 'vitest';

import { UiNodeType } from '../graph/UiNodeType';
import type { UiNode } from '../graph/UiNode';
import { LayoutHarness } from './LayoutTestUtils';
import { Constraints } from './LayoutTypes';

/**
 * What laying a page out keeps in memory, a node: its record, the
 * numbers V8 keeps outside it (every number that is not whole, once any
 * record has one in that field), the measurements it remembers and the
 * constraints it was asked with. An application of 60,000 nodes has that
 * many times over, so a field added to every record for the sake of a few
 * is found here.
 *
 * The limit is a little over what was measured. Over it, see whether what
 * was added belongs in one of the groups in `LayoutRecord.ts` that a
 * record gets only when it needs them.
 *
 * V8 lays the same objects out differently from one Node to the next, so
 * each has its own limit: Node 24, which CI runs, measured 2,665 bytes
 * (3,072 before the groups), Node 26 2,418 (2,765). Each limit still fails
 * on the size before the groups. A Node not listed gets the loosest.
 */
const LIMITS: Readonly<Record<number, number>> = { 24: 2750, 26: 2500 };
const LIMIT = LIMITS[Number(process.versions.node.split('.')[0])] ?? 2900;

/** The collector, which a process is not given unless it asks. */
function collector(): () => void {
  setFlagsFromString('--expose-gc');
  return runInNewContext('gc') as () => void;
}

describe('the memory of a laid-out page', () => {
  function page(h: LayoutHarness, rows: number, prefix: string): UiNode {
    const node = (id: string, type: UiNodeType, props: Record<string, unknown>, ...children: UiNode[]): UiNode => {
      const made = h.createNode(`${prefix}${id}`, type);
      for (const [name, value] of Object.entries(props)) made.setProperty(name, value);
      h.append(made, ...children);
      return made;
    };
    return node(
      'page',
      UiNodeType.Column,
      { padding: 24, gap: 8 },
      ...Array.from({ length: rows }, (_, r) =>
        node(
          `row${r}`,
          UiNodeType.Row,
          { gap: 12, y: 'center', padding: 12 },
          node(`mark${r}`, UiNodeType.Box, { width: 36, height: 36 }),
          node(
            `lines${r}`,
            UiNodeType.Column,
            { flex: 1, gap: 2 },
            // A width that is not whole, as any measured text has in a browser.
            node(`title${r}`, UiNodeType.Text, { text: `Person ${r}`, fontSize: 15.5 }),
            node(`note${r}`, UiNodeType.Text, { text: 'some words that fit', fontSize: 12.5 })
          )
        )
      )
    );
  }

  it(`is under ${LIMIT} bytes a node`, () => {
    const gc = collector();
    const used = (): number => {
      for (let i = 0; i < 4; i++) gc();
      return process.memoryUsage().heapUsed;
    };
    const ROWS = 2000;
    const NODES = 1 + ROWS * 5;
    // Once first, so that neither compiled code nor shared tables are counted.
    const warm = new LayoutHarness();
    warm.layout(page(warm, 50, 'warm'), Constraints.tight(800, 600));

    const h = new LayoutHarness();
    const root = page(h, ROWS, '');
    const before = used();
    h.layout(root, Constraints.tight(1200, 800));
    const each = (used() - before) / NODES;
    expect(h.record(root).placedOnce).toBe(true);
    // eslint-disable-next-line no-console
    console.info(`[memory budget] a laid-out node: ${each.toFixed(0)} bytes`);
    expect(each).toBeLessThan(LIMIT);
  });
});
