import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { ReviewQueue, QUEUE } from './FrameBudgetExample';

function mount() {
  return renderTest(createComponent(ReviewQueue, {}), { width: 560, height: 600 });
}

describe('the docs frame budget example', () => {
  it('queues forty orders', () => {
    const ui = mount();
    ui.frame();
    expect(QUEUE).toHaveLength(40);
    expect(ui.getByText(QUEUE[0]!.id)).toBeDefined();
  });

  // #region budget
  it('measures a handful of nodes when one row changes', async () => {
    const ui = mount();
    await ui.settle();
    const before = ui.frames.length;

    ui.fireEvent.click(ui.getAllByRole('button', { name: 'Mark checked' })[3]!);
    await ui.settle();

    const changed = ui.frames.slice(before);
    const measured = changed.reduce((sum, frame) => sum + frame.measured, 0);
    expect(ui.getAllByText('Checked')).toHaveLength(1);
    expect(measured).toBeLessThan(20);
    expect(changed.every(frame => frame.phases.patches === 0)).toBe(true);
  });

  it('draws no frame when nothing changed', async () => {
    const ui = mount();
    await ui.settle();
    const before = ui.frames.length;

    ui.frame();

    expect(ui.frames).toHaveLength(before);
  });
  // #endregion budget
});
