import { describe, expect, it } from 'vitest';

import { UiNodeType, type UiNode } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ActivityFeed, entryOf, ESTIMATE, FIRST_ENTRY, NEWER, OLDER, STARTING_ENTRIES } from './RecipeFeedExample';

const SIZE = { width: 460, height: 380 };
const VIEWPORT = 220;
/** 220 px of list over entries of about 54, plus three of overscan each side. */
const WINDOW_CEILING = 16;

function screen(): Rendered {
  return renderTest(createComponent(ActivityFeed, {}), SIZE);
}

/** The scroll container that is the feed. */
function feed(ui: Rendered): UiNode {
  const found: UiNode[] = [];
  const visit = (node: UiNode): void => {
    if (node.type === UiNodeType.ScrollView) {
      found.push(node);
    }
    for (let child = node.firstChild; child !== null; child = child.nextSibling) {
      visit(child);
    }
  };
  visit(ui.runtime.debugRoot());
  return found[0]!;
}

/** The entries that exist right now, top to bottom. */
function entries(ui: Rendered): UiNode[] {
  return ui.getAllByRole('listitem');
}

/** The time line of every mounted entry, top to bottom: unique per entry. */
function times(ui: Rendered): string[] {
  return entries(ui).map(node => ui.textOf(node)[0]);
}

/**
 * Where a mounted entry is on screen, by its time line. A layout box is
 * where the entry sits in the scrolled content, so the scroll offset
 * comes off it: what the reader sees move is the difference.
 */
function yOf(ui: Rendered, when: string): number {
  const found = entries(ui).find(node => ui.textOf(node)[0] === when);
  if (found === undefined) {
    throw new Error(`the entry at ${when} is not mounted`);
  }
  return ui.getLayout(found).y - scrollY(ui);
}

function scrollY(ui: Rendered): number {
  return ui.explain(feed(ui)).scroll?.scrollY ?? 0;
}

function press(ui: Rendered, name: string): void {
  ui.fireEvent.click(ui.getByRole('button', { name }));
  ui.frame();
  ui.frame();
}

function wheel(ui: Rendered, deltaY: number): void {
  const box = ui.getLayout(feed(ui));
  ui.fireEvent.wheel({ x: box.x + box.width / 2, y: box.y + box.height / 2, deltaY });
  ui.frame();
  ui.frame();
}

/**
 * What the page claims: the feed mounts a window however long it is;
 * entries arriving at the end leave the reader exactly where they are;
 * older entries loaded above keep the reader on the entry they were
 * reading, to within a fraction of an entry; and the jump lands on the
 * newest entry by asking for more scroll than there is.
 */
describe('the virtualized feed recipe', () => {
  it('works out each entry from its number, the same on every call', () => {
    expect(entryOf(1042)).toEqual(entryOf(1042));
    expect(entryOf(1042).when).not.toBe(entryOf(1043).when);
  });

  it('mounts a window of the feed, and says how long the feed really is', () => {
    const ui = screen();

    const mounted = entries(ui);
    // 220 px of viewport over entries of 50 and 66, plus the overscan.
    expect(mounted.length).toBe(7);
    expect(mounted.length).toBeLessThan(WINDOW_CEILING);
    expect(ui.getByRole('list')).toHaveSemantics({ role: 'list', name: 'Shop activity' });
    expect(ui.getSemantics(mounted[0])).toMatchObject({ posInSet: 1, setSize: STARTING_ENTRIES });
    expect(times(ui)[0]).toBe(entryOf(FIRST_ENTRY).when);
    // 120 entries at the estimate is 6,960 px. The seven that are mounted
    // have been measured, which corrects it to 6,928; the other 113 are
    // still estimates.
    expect(ui.explain(feed(ui)).scroll?.contentHeight).toBe(6928);
  });

  it('leaves the reader where they are when newer entries arrive at the end', () => {
    const ui = screen();
    wheel(ui, 1200);
    const top = times(ui)[0];
    const where = yOf(ui, top);
    const before = entries(ui).length;

    press(ui, `Show ${NEWER} new`);

    expect(times(ui)[0]).toBe(top);
    expect(yOf(ui, top)).toBe(where);
    expect(scrollY(ui)).toBe(1200);
    expect(entries(ui).length).toBe(before);
    expect(ui.getSemantics(entries(ui)[0]).setSize).toBe(STARTING_ENTRIES + NEWER);
  });

  it('keeps the reader on the same entry when older entries load above it', () => {
    const ui = screen();
    wheel(ui, 1200);
    const top = times(ui)[0];
    const where = yOf(ui, top);

    press(ui, 'Load older');

    expect(ui.getSemantics(entries(ui)[0]).setSize).toBe(STARTING_ENTRIES + OLDER);
    // The same entry, within one entry of where it was. Not exact: the
    // ten that arrived have never been measured, so the offset moves by
    // the window's estimate of them, and they are a little taller.
    expect(yOf(ui, top) - where).toBe(32);
    expect(Math.abs(yOf(ui, top) - where)).toBeLessThan(ESTIMATE);
    expect(entries(ui).length).toBeLessThan(WINDOW_CEILING);
  });

  it('jumps to the newest entry by asking for more scroll than there is', () => {
    const ui = screen();

    press(ui, 'Jump to newest');

    const scroll = ui.explain(feed(ui)).scroll;
    expect(scroll?.scrollY).toBe((scroll?.contentHeight ?? 0) - VIEWPORT);
    expect(times(ui)).toContain(entryOf(FIRST_ENTRY + STARTING_ENTRIES - 1).when);
    expect(entries(ui).length).toBeLessThan(WINDOW_CEILING);
  });
});
