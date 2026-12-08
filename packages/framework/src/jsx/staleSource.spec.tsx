import { BehaviorSubject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { type UiChild } from 'gesso-core';

import { mountRuntime } from '../app/RuntimeTestUtils';
import type { ComponentContext, Inputs } from '../FunctionComponent';

/** Reads its label once, the way a body should not. */
function Snapshot(inputs: Inputs<{ label: string }>, _ctx: ComponentContext): UiChild {
  return <text text={`Hello ${inputs.label.value}`} />;
}

describe('the stale-read warning, written in JSX', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('says where the element that feeds the cell is written', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const label = new BehaviorSubject('A');
    mountRuntime(
      <column>
        <Snapshot label={label} />
      </column>
    );
    label.next('B');

    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toMatch(/The element is written at .*staleSource\.spec\.tsx:\d+:\d+\.$/);
  });
});
