import { describe, expect, it } from 'vitest';

import { createComponent, formatNodeReport } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ProductCard } from './DeadClickExample';

function mount() {
  return renderTest(createComponent(ProductCard, {}), { width: 340, height: 200 });
}

/** The pointer over the middle of the Add to cart button, as a person aims it. */
function pointAtButton(ui: ReturnType<typeof mount>) {
  const box = ui.getLayout(ui.getByRole('button', { name: 'Add to cart' }));
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  ui.fireEvent.pointerMove(at.x, at.y);
  ui.frame();
  return at;
}

describe('the docs dead click example', () => {
  it('is a dead click: the press opens the product and adds nothing', () => {
    const ui = mount();
    const at = pointAtButton(ui);

    // A real press, hit-tested at the pointer, as a person makes it.
    ui.fireEvent.pointerDown(at.x, at.y);
    ui.fireEvent.pointerUp(at.x, at.y);
    ui.frame();

    expect(ui.getByText('0 in cart')).toBeDefined();
  });

  // #region report
  it('says what took the press, and that a listening button is beneath it', () => {
    const ui = mount();
    pointAtButton(ui);

    // The node a press at the pointer reaches, and the inspector's
    // report on it: plain data, the same in a test as in the panel.
    const report = ui.runtime.inspectNode(ui.runtime.input.pointer.hoveredNode!);

    expect(report.type).toBe('box');
    expect(report.listens).toEqual(['click']);
    expect(report.beneath.find(under => under.type === 'button')).toMatchObject({
      owner: 'Button',
      listens: expect.arrayContaining(['click'])
    });
    expect(formatNodeReport(report)).toContain('beneath, at the pointer:');
  });
  // #endregion report

  it('crosses a thread unchanged, because it is plain data', () => {
    const ui = mount();
    pointAtButton(ui);
    const report = ui.runtime.inspectNode(ui.runtime.input.pointer.hoveredNode!);

    const plain = {
      type: report.type,
      listens: report.listens,
      beneath: report.beneath,
      props: report.props,
      explanation: report.explanation
    };
    expect(structuredClone(plain)).toEqual(plain);
  });
});
