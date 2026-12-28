// #region fixture
import { test as base } from '@playwright/test';
import { withGesso } from 'gesso-testing/playwright';

export const test = base.extend({
  page: async ({ page }, use) => {
    await use(await withGesso(page));
  }
});

export { expect } from '@playwright/test';
// #endregion fixture
