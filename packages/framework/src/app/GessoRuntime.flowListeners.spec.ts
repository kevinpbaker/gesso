import { describe, expect, it } from 'vitest';
import { BehaviorSubject } from 'rxjs';

import { Box, Column, ScrollView, defineModifier, type UiChild } from 'gesso-core';
import { mountRuntime } from './RuntimeTestUtils';

/**
 * Flow listeners on a scrolled page. A scroll changes no node's place
 * in the layout, so the notifier reads only the container that
 * scrolled (`LayoutNotifier.notify`); these are the frames where that
 * shortcut must not hide a change.
 */
describe('flow listeners in a scrolled list', () => {
  function page() {
    const heard: string[] = [];
    const watch = defineModifier<string>({
      name: 'watch',
      attach(host, name) {
        host.onFlowLayout(box => heard.push(`${name} ${box.y},${box.height}`));
      }
    });
    const offset = new BehaviorSubject(0);
    const tall = new BehaviorSubject(40);
    const last = new BehaviorSubject(40);
    const more = new BehaviorSubject<UiChild[]>([]);
    const row = (name: string, height: number | BehaviorSubject<number>): UiChild =>
      Box({ height, modifiers: [watch(name)] });
    const mounted = mountRuntime(
      ScrollView(
        { width: 200, height: 100, scrollY: offset, modifiers: [watch('list')] },
        // A fixed height, so a row that grows at the end moves nothing else.
        Column({ height: 300 }, Column({}, more), row('a', 40), row('b', tall), row('c', last)),
        Box({ height: 1000 })
      ),
      { width: 200, height: 100 }
    );
    mounted.frame(0);
    mounted.frame();
    heard.length = 0;
    const add = (name: string): void => more.next([row(name, 40)]);
    return { ...mounted, heard, offset, tall, last, add };
  }

  it('tells the list of its own scroll and no row', () => {
    const { frame, heard, offset } = page();
    offset.next(30);
    frame();
    expect(heard).toEqual(['list 0,100']);
  });

  it('tells a row that grew on the frame its list scrolled, and the row it pushed down', () => {
    const { frame, heard, offset, tall } = page();
    offset.next(30);
    tall.next(60);
    frame();
    expect(heard).toEqual(expect.arrayContaining(['list 0,100', 'b 40,60', 'c 100,40']));
    expect(heard.filter(line => line.startsWith('a '))).toEqual([]);
  });

  it('tells a row that grew alone, moving nothing else, on the frame its list scrolled', () => {
    // The one box written is inside a container scrolled this frame,
    // which a renderer's version leaves alone (`heldByScroll`).
    const { frame, heard, offset, last } = page();
    offset.next(30);
    last.next(60);
    frame();
    expect(heard).toEqual(expect.arrayContaining(['list 0,100', 'c 80,60']));
  });

  it('tells a row added while the list scrolls', () => {
    const { frame, heard, offset, add } = page();
    offset.next(30);
    frame();
    heard.length = 0;
    add('d');
    offset.next(40);
    frame();
    expect(heard).toEqual(expect.arrayContaining(['d 0,40', 'a 40,40']));
  });
});
