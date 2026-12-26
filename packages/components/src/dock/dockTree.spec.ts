import { describe, expect, it } from 'vitest';

import {
  closeDockPanel,
  dockColumn,
  dockRow,
  dockTabs,
  groupsOf,
  moveDockPanel,
  openDockPanels,
  planDock,
  resizeDock,
  reviveDock,
  showDockPanel,
  tidyDock,
  type DockNode,
  type DockPart,
  type DockPlace,
  type DockSide
} from './dockTree';

/** A tree said shortly: `(a|b*)` a group showing `b`, `[x y]` a row, `{x y}` a column, with shares in percent. */
function say(node: DockNode | null): string {
  if (node === null) return 'nothing';
  if (node.kind === 'tabs') {
    return `(${node.panels.map(panel => (panel === node.active && node.panels.length > 1 ? `${panel}*` : panel)).join('|')})`;
  }
  const parts = node.children.map((child, index) => `${say(child)}${Math.round((node.sizes?.[index] ?? NaN) * 100)}`);
  return node.direction === 'row' ? `[${parts.join(' ')}]` : `{${parts.join(' ')}}`;
}
const idOf = (tree: DockNode | null, panel: string): string =>
  groupsOf(tree).find(group => group.panels.includes(panel))!.id!;

describe('a tidy layout', () => {
  it('shares room evenly, and by what is asked for', () => {
    expect(say(tidyDock(dockRow(['a', 'b'])))).toBe('[(a)50 (b)50]');
    expect(say(tidyDock(dockRow(['a', dockColumn(['b', dockTabs(['c', 'd'], 'd')])], [1, 3])))).toBe(
      '[(a)25 {(b)50 (c|d*)50}75]'
    );
  });

  it('has no empty groups, no splits of one, and no split inside one of its own direction', () => {
    expect(say(tidyDock(dockRow([dockTabs([]), 'a'])))).toBe('(a)');
    expect(say(tidyDock(dockRow([dockRow(['a', 'b']), dockColumn([dockRow(['c'])])])))).toBe('[(a)25 (b)25 (c)50]');
    expect(tidyDock(dockColumn([dockTabs([])]))).toBeNull();
  });

  it('has a panel once, and none that is refused', () => {
    expect(say(tidyDock(dockRow(['a', dockTabs(['a', 'b', 'gone'])]), key => key !== 'gone'))).toBe('[(a)50 (b)50]');
  });

  it('gives groups ids of their own, and keeps the ones they have', () => {
    const tree = tidyDock(
      dockRow([{ kind: 'tabs', id: 'g1', panels: ['a'] }, 'b', { kind: 'tabs', id: 'g1', panels: ['c'] }])
    )!;
    expect(groupsOf(tree).map(group => group.id)).toEqual(['g1', 'g2', 'g3']);
  });

  it('makes room for a part whose share is missing or no share at all', () => {
    expect(say(tidyDock(dockRow(['a', 'b', 'c'], [0.5, 0.25])))).toBe('[(a)44 (b)22 (c)33]');
    expect(say(tidyDock(dockRow(['a', 'b'], [NaN, -1])))).toBe('[(a)50 (b)50]');
  });
});

describe('moving a panel', () => {
  const start = tidyDock(dockRow([dockTabs(['a', 'b', 'c'], 'b'), 'd'], [3, 1]))!;

  it('joins the tabs of another group, where it is put and in front', () => {
    expect(say(moveDockPanel(start, 'b', { kind: 'tabs', group: idOf(start, 'd'), index: 0 }))).toBe(
      '[(a|c*)75 (b*|d)25]'
    );
    expect(say(moveDockPanel(start, 'b', { kind: 'tabs', group: idOf(start, 'd') }))).toBe('[(a|c*)75 (d|b*)25]');
  });

  it('moves within its own tabs', () => {
    expect(say(moveDockPanel(start, 'a', { kind: 'tabs', group: idOf(start, 'a'), index: 2 }))).toBe(
      '[(b|c|a*)75 (d)25]'
    );
  });

  it('takes half of the group it is put beside', () => {
    expect(say(moveDockPanel(start, 'c', { kind: 'beside', group: idOf(start, 'a'), side: 'bottom' }))).toBe(
      '[{(a|b*)50 (c)50}75 (d)25]'
    );
    expect(say(moveDockPanel(start, 'c', { kind: 'beside', group: idOf(start, 'a'), side: 'left' }))).toBe(
      '[(c)38 (a|b*)38 (d)25]'
    );
  });

  it('takes a side of the whole', () => {
    expect(say(moveDockPanel(start, 'd', { kind: 'edge', side: 'top' }))).toBe('{(d)25 (a|b*|c)75}');
    expect(say(moveDockPanel(start, 'c', { kind: 'edge', side: 'right' }))).toBe('[(a|b*)56 (d)19 (c)25]');
  });

  it('changes nothing beside the group it is alone in, or with a group that is not there', () => {
    expect(moveDockPanel(start, 'd', { kind: 'beside', group: idOf(start, 'd'), side: 'left' })).toEqual(start);
    expect(moveDockPanel(start, 'a', { kind: 'tabs', group: 'none' })).toEqual(start);
    expect(say(moveDockPanel(dockTabs(['a']), 'a', { kind: 'edge', side: 'left' }))).toBe('(a)');
  });
});

describe('opening and closing', () => {
  const start = tidyDock(dockRow([dockTabs(['a', 'b'], 'b'), 'c']))!;

  it('shows the neighbour of a panel that closes, and gives a group that empties away', () => {
    expect(say(closeDockPanel(start, 'b'))).toBe('[(a)50 (c)50]');
    expect(say(closeDockPanel(start, 'c'))).toBe('(a|b*)');
    expect(closeDockPanel(dockTabs(['a']), 'a')).toBeNull();
  });

  it('brings an open panel to the front, and opens one that is not', () => {
    expect(say(showDockPanel(start, 'a'))).toBe('[(a*|b)50 (c)50]');
    expect(say(showDockPanel(start, 'z'))).toBe('[(a|b|z*)50 (c)50]');
    expect(say(showDockPanel(start, 'z', { kind: 'edge', side: 'bottom' }))).toBe('{[(a|b*)50 (c)50]75 (z)25}');
    expect(say(showDockPanel(null, 'z'))).toBe('(z)');
    expect(openDockPanels(start)).toEqual(['a', 'b', 'c']);
  });
});

describe('a layout read back', () => {
  it('is the one that was saved', () => {
    const tree = tidyDock(dockRow([dockTabs(['a', 'b'], 'b'), dockColumn(['c', 'd'], [1, 4])]))!;
    expect(reviveDock(JSON.parse(JSON.stringify(tree)))).toEqual(tree);
  });

  it('is null for anything else, and leaves out what it cannot use', () => {
    for (const raw of [null, 7, 'x', [], {}, { kind: 'split' }, { kind: 'tabs', panels: 'a' }]) {
      expect(reviveDock(raw)).toBeNull();
    }
    const raw = {
      kind: 'split',
      direction: 'up',
      sizes: ['x', 2],
      children: [{ kind: 'tabs', panels: ['a', 3] }, { kind: '?' }]
    };
    expect(say(reviveDock(raw))).toBe('(a)');
  });
});

describe('measuring out', () => {
  const tree = tidyDock(dockRow(['a', dockColumn(['b', 'c'], [1, 3])], [1, 3]))!;

  it('gives each group its box, and reads parts and the seams between them in order', () => {
    const plan = planDock(tree);
    expect(plan.groups.map(({ box }) => box)).toEqual([
      { x: 0, y: 0, width: 0.25, height: 1 },
      { x: 0.25, y: 0, width: 0.75, height: 0.25 },
      { x: 0.25, y: 0.25, width: 0.75, height: 0.75 }
    ]);
    expect(plan.order).toEqual([
      { group: 'g1' },
      { seam: ':0 row' },
      { group: 'g2' },
      { seam: '/1:0 column' },
      { group: 'g3' }
    ]);
  });

  it('moves one seam and leaves the rest', () => {
    expect(say(resizeDock(tree, '/1', 0, 0.5))).toBe('[(a)25 {(b)50 (c)50}75]');
    expect(say(resizeDock(tree, '', 0, 0.4))).toBe('[(a)40 {(b)25 (c)75}60]');
  });
});

describe('any run of moves', () => {
  it('keeps every panel once, in a tidy layout that fills the whole', () => {
    let seed = 7;
    const random = (below: number): number => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % below;
    };
    const keys = ['a', 'b', 'c', 'd', 'e', 'f'];
    const sides: readonly DockSide[] = ['left', 'right', 'top', 'bottom'];
    let tree = tidyDock(dockTabs(keys)) as DockPart;
    for (let step = 0; step < 2000; step++) {
      const groups = groupsOf(tree);
      const group = groups[random(groups.length)]!.id;
      const side = sides[random(4)]!;
      const places: readonly DockPlace[] = [
        { kind: 'tabs', group, index: random(4) },
        { kind: 'beside', group, side },
        { kind: 'edge', side }
      ];
      tree = moveDockPanel(tree, keys[random(keys.length)]!, places[random(3)]!) as DockPart;
      expect([...openDockPanels(tree)].sort()).toEqual(keys);
      expect(new Set(groupsOf(tree).map(each => each.id)).size).toBe(groupsOf(tree).length);
      const area = planDock(tree).groups.reduce((sum, { box }) => sum + box.width * box.height, 0);
      expect(area).toBeCloseTo(1, 6);
      const again = tidyDock(tree);
      expect(say(again)).toBe(say(tree));
    }
  });
});
