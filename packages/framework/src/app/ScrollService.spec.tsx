import { describe, expect, it } from 'vitest';

import type { UiChild, UiNode } from 'gesso-core';

import type { ComponentContext } from '../FunctionComponent';
import { ScrollService } from './ScrollService';
import { mountRuntime } from './RuntimeTestUtils';

/** A page 200 tall that scrolls, with a screen low on it that scrolls by itself and has a row low in it. */
function page(inert: { readonly screen?: boolean; readonly row?: boolean }) {
  let scroll!: ScrollService;
  let outer!: UiNode;
  let inner!: UiNode;
  let row!: UiNode;
  let screen!: UiNode;
  function Page(_inputs: unknown, ctx: ComponentContext): UiChild {
    scroll = ctx.inject(ScrollService);
    return (
      <scrollview width={300} height={200} ref={(node: UiNode | null) => void (node !== null && (outer = node))}>
        <column>
          <box height={500} />
          <box
            height={150}
            flexShrink={0}
            inert={inert.screen}
            ref={(node: UiNode | null) => void (node !== null && (screen = node))}>
            <scrollview width={300} height={150} ref={(node: UiNode | null) => void (node !== null && (inner = node))}>
              <column>
                <box height={400} />
                <box
                  height={30}
                  inert={inert.row}
                  ref={(node: UiNode | null) => void (node !== null && (row = node))}
                />
              </column>
            </scrollview>
          </box>
          <box height={500} />
        </column>
      </scrollview>
    );
  }
  const mounted = mountRuntime(<Page />);
  mounted.frame();
  const reveal = (node: UiNode): { outer: number; inner: number } => {
    scroll.scrollIntoView(node, 0);
    mounted.frame();
    return { outer: Number(outer.getProperty('scrollY') ?? 0), inner: Number(inner.getProperty('scrollY') ?? 0) };
  };
  return { mounted, reveal, row: () => row, screen: () => screen, byHand: () => scroll.scrolledByHandAt(outer) };
}

describe('ScrollService.scrollIntoView', () => {
  it('scrolls every container above the node', () => {
    const { reveal, row } = page({});
    // The row's 30 at the foot of the screen's 150, and the screen's foot at the page's.
    expect(reveal(row())).toEqual({ outer: 450, inner: 280 });
  });

  it('asked for inside an inert subtree, scrolls what is in it and not the page around it', () => {
    const { reveal, row } = page({ screen: true });
    expect(reveal(row())).toEqual({ outer: 0, inner: 280 });
  });

  it('brings the inert node itself into view, as it is the page that shows it', () => {
    expect((({ reveal, screen }) => reveal(screen()))(page({ screen: true }))).toEqual({ outer: 450, inner: 0 });
    expect((({ reveal, row }) => reveal(row()))(page({ row: true }))).toEqual({ outer: 450, inner: 280 });
  });
});

describe('ScrollService.scrolledByHandAt', () => {
  it('says when a person last scrolled the container, and nothing of what the app scrolled', () => {
    const { mounted, reveal, row, byHand } = page({});
    reveal(row());
    expect(byHand()).toBe(-Infinity);
    const before = performance.now();
    mounted.runtime.wheel(10, 10, 0, -60);
    mounted.frame();
    expect(byHand()).toBeGreaterThanOrEqual(before);
  });
});
