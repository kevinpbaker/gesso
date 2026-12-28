import { afterEach, describe, expect, it } from 'vitest';

import { resolveProperty, UiProperties } from 'gesso-core';
import { DEFAULT_LINE_HEIGHT_FACTOR, isNormalLineHeight } from 'gesso-core/internal';

import { renderTest, type Rendered } from './renderTest';

/**
 * `lineHeight: 'normal'` cascades as the keyword, as CSS inherits it:
 * text under it that sets a size of its own keeps the font's own line
 * at that size, where an inherited pixel height would be dropped for
 * `size × 1.2`. The test measurer's font is 0.8 em above and 0.2 below,
 * so a normal line is the size itself.
 */
let ui: Rendered;
afterEach(() => ui?.unmount());

describe("lineHeight: 'normal'", () => {
  it("lays text out in the font's own line, on the node and under a container that sets it", async () => {
    ui = renderTest(
      <column>
        <text text="own" fontSize={30} lineHeight="normal" />
        <box lineHeight="normal">
          <column>
            <text text="inherited" fontSize={20} />
          </column>
        </box>
        <text text="unset" fontSize={20} />
      </column>,
      { width: 400, height: 300 }
    );
    await ui.settle();
    const own = ui.getByText('own');
    expect(ui.getLayout(own).height).toBe(30);
    const inherited = ui.getByText('inherited');
    expect(isNormalLineHeight(resolveProperty(inherited, UiProperties.lineHeight))).toBe(true);
    expect(ui.getLayout(inherited).height).toBe(20);
    expect(ui.getLayout(ui.getByText('unset')).height).toBeCloseTo(20 * DEFAULT_LINE_HEIGHT_FACTOR);
  });
});
