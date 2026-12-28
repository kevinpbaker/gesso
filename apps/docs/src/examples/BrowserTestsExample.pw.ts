import { expect, test } from './BrowserTestsFixture';

test.beforeEach(({ page }) => page.goto('/?example=browsertests'));

// #region joins
test('joins the waitlist', async ({ page }) => {
  const join = page.getByRole('button', { name: 'Join the waitlist' });
  await expect(join).toBeDisabled();

  await page.getByRole('textbox', { name: 'Your name' }).fill('Mai Tran');
  await page.getByRole('checkbox', { name: 'Text me when a seat opens' }).check();
  await join.click();

  await expect(page.getByRole('status')).toHaveText('Mai Tran is number 4 on the waitlist, by text.');
});
// #endregion joins

test('what the page says to assert is what the page can assert', async ({ page }) => {
  // #region asserts
  const name = page.getByRole('textbox', { name: 'Your name' });
  await name.fill('Mai Tran');
  await expect(name).toHaveText('Mai Tran');
  await expect(page.locator(':focus')).toHaveAttribute('data-gesso-field', 'Your name');
  // #endregion asserts
});
