import { describe, expect, it } from 'vitest';

import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import { App } from './InstallCheckExample';

/** The installation page's check: an element tree with no state draws as it is written. */
describe('the docs installation check', () => {
  it('draws the two lines of text', () => {
    const ui = renderTest(App, { width: 340, height: 120 });

    expect(ui.getByText('Juniper Ceramics')).toBeDefined();
    expect(ui.getByText('Drawn in a worker')).toBeDefined();
  });
});
