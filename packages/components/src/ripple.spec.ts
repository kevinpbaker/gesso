import { describe, expect, it } from 'vitest';

import { renderTest } from 'gesso-testing';
import { Box, ripple, type DecorationShape, type UiNode } from 'gesso-core';

/**
 * `ripple()`, the core modifier, as HighGuide's `appRipple` draws it on
 * a card's add button, the heart, a brand's "+", the Sort rows and the
 * Recommended By rail: from the click, a circle as wide as the node's
 * longer side, growing to four times that and fading as it goes.
 */
function mount(props: Record<string, unknown> = {}) {
  const ui = renderTest(
    Box(
      { width: 300, height: 200, x: 'start', y: 'start', padding: 20 },
      Box({
        label: 'Add',
        width: 120,
        height: 40,
        borderRadius: 20,
        backgroundColor: '#ffffff',
        modifiers: [ripple()],
        ...props
      })
    ),
    { width: 300, height: 200 }
  );
  ui.frame();
  const button = ui.getByLabel('Add');
  const click = (x: number, y: number): void => {
    ui.fireEvent.pointerDown(x, y);
    ui.fireEvent.pointerUp(x, y);
  };
  const shapes = (): readonly DecorationShape[] => (button as UiNode).decorations ?? [];
  return { ui, button, click, shapes };
}

describe('ripple', () => {
  it('is drawn under the children by default, and over them with `over`, for a button its opaque art fills', () => {
    const under = mount();
    under.click(50, 30);
    under.ui.frame(0);
    under.ui.frame(100);
    expect(under.shapes()[0]!.after).toBeUndefined();

    const over = mount({ modifiers: [ripple({ over: true })] });
    over.click(50, 30);
    over.ui.frame(0);
    over.ui.frame(100);
    expect(over.shapes()[0]).toMatchObject({ after: 'children', clip: 'node' });
  });

  it('starts from the click, as wide as the longer side, cut to the node, and grows and fades', () => {
    const { ui, click, shapes } = mount();
    // 30 in and 10 down from the button's top left, at 20, 20.
    click(50, 30);
    ui.frame(0);
    ui.frame(100);
    const [early] = shapes();
    expect(early).toMatchObject({ kind: 'fill', clip: 'node' });
    // Centred on the click, in the node's own pixels.
    expect(early!.x! + early!.width! / 2).toBeCloseTo(30);
    expect(early!.y! + early!.height! / 2).toBeCloseTo(10);
    const color = (shape: DecorationShape) => shape.color as { a: number };
    expect(color(early!).a).toBeGreaterThan(0);
    expect(color(early!).a).toBeLessThan(0.7);

    ui.frame(500);
    const [later] = shapes();
    expect(later!.width!).toBeGreaterThan(early!.width!);
    expect(color(later!).a).toBeLessThan(color(early!).a);
    // At its end it is four times the longer side, 120, across: and gone.
    expect(later!.width!).toBeLessThanOrEqual(480);

    ui.frame(900);
    expect(shapes()).toHaveLength(0);
  });

  it('draws nothing on a disabled node', () => {
    const { ui, click, shapes } = mount({ disabled: true });
    click(50, 30);
    ui.frame(0);
    ui.frame(100);
    expect(shapes()).toHaveLength(0);
  });
});
