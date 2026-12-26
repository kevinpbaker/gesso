import { expect, test } from '../../apps/docs/src/examples/BrowserTestsFixture.ts';
import { test as plain } from '@playwright/test';

/**
 * What `gesso-testing/playwright` promises, against the docs site's own
 * examples in a real browser. `/?example=dialog` is the example behind
 * `<LiveExample id="dialog" />`; see `main.ts`.
 */

plain('without the helper, the canvas is in the way of an ordinary click', async ({ page }) => {
  // The reason for the package. If this ever stops failing, Playwright or
  // the mirror has changed and the helper may no longer be needed.
  await page.goto('/?example=dialog');
  const refund = page.getByRole('button', { name: 'Refund' });
  await refund.waitFor();

  const message = await refund.click({ timeout: 1500 }).then(
    () => 'clicked',
    (error: Error) => error.message
  );

  expect(message).toContain('intercepts pointer events');
});

test('clicks through a dialog, and will not press what the dialog covers', async ({ page }) => {
  await page.goto('/?example=dialog');
  const dialog = page.getByRole('dialog', { name: /Refund order/ });

  await page.getByRole('button', { name: 'Refund' }).click();
  await expect(dialog).toBeVisible();

  const covered = page.getByRole('button', { name: 'Print labels' });
  // Long enough for a busy machine to get past Playwright's own checks and ask the app.
  await expect(covered.click({ timeout: 4000 })).rejects.toThrow(/which the app draws over it/);

  await dialog.getByRole('button', { name: 'Refund' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/Refunded$/)).toBeVisible();
});

test('waits for a control to be enabled, and says so when it never is', async ({ page }) => {
  await page.goto('/?example=browsertests');
  const join = page.getByRole('button', { name: 'Join the waitlist' });
  // The app is up, so what the short timeout runs out on is the button.
  await expect(join).toBeDisabled();

  await expect(join.click({ timeout: 700 })).rejects.toThrow(/locator\.click: Timeout[^]*element is not enabled/);

  await join.hover();

  // Pressed before the name is there, and it lands once it is.
  const pressed = join.click();
  await page.getByRole('textbox', { name: 'Your name' }).fill('Mai Tran');
  await pressed;
  await expect(page.getByRole('status')).toHaveText('Mai Tran is number 4 on the waitlist.');
});

test('says which locator matched nothing, under the name of the action', async ({ page }) => {
  await page.goto('/?example=browsertests');

  await expect(page.getByRole('button', { name: 'Leave' }).click({ timeout: 300 })).rejects.toThrow(
    /^locator\.click: Timeout 300ms exceeded/
  );
  await expect(page.getByRole('textbox', { name: 'Leave' }).fill('x', { timeout: 300 })).rejects.toThrow(
    /^locator\.fill: Timeout (?:299|300)ms exceeded/
  );
});

test('fills, reads, edits and leaves a field', async ({ page }) => {
  await page.goto('/?example=browsertests');
  const name = page.getByRole('textbox', { name: 'Your name' });

  await name.fill('Mai');
  // One field while it is focused, not two: the shell's hidden one stands aside.
  await expect(page.getByRole('textbox')).toHaveCount(1);
  await expect(page.getByLabel('Your name')).toHaveCount(1);
  await expect(name).toHaveText('Mai');
  expect(await name.inputValue()).toBe('Mai');

  await name.fill('Mai Tran');
  await expect(name).toHaveText('Mai Tran');
  await name.press('End');
  await name.pressSequentially('g');
  await name.press('Backspace');
  await name.pressSequentially('!');
  await expect(name).toHaveText('Mai Tran!');

  await name.clear();
  await expect(name).toHaveText('');
  await name.blur();
  await expect(page.locator('[data-gesso-field]')).toHaveCount(0);
});

// The app goes by the browser's user agent for which key selects all, and
// Playwright's by the machine the test runs on. A device profile makes the
// two differ: Desktop Chrome says Windows on a Mac.
for (const [system, userAgent] of [
  ['a Mac', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'],
  ['Windows', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)']
]) {
  test.describe(`in a browser that says it is on ${system}`, () => {
    test.use({ userAgent });

    test('replaces what a field holds', async ({ page }) => {
      await page.goto('/?example=browsertests');
      const name = page.getByRole('textbox', { name: 'Your name' });

      await name.fill('Mai');
      await name.fill('Lena Ortiz');
      await expect(name).toHaveText('Lena Ortiz');
      await name.clear();
      await expect(name).toHaveText('');
    });
  });
}

test('ticks and unticks, once each', async ({ page }) => {
  await page.goto('/?example=browsertests');
  const texts = page.getByRole('checkbox', { name: 'Text me when a seat opens' });

  await texts.check();
  await texts.check();
  await expect(texts).toBeChecked();
  await texts.setChecked(false);
  await expect(texts).not.toBeChecked();
  await texts.setChecked(true);
  await texts.uncheck();
  await expect(texts).not.toBeChecked();
});

test('chooses from a select', async ({ page }) => {
  await page.goto('/?example=form');
  const kind = page.getByRole('combobox', { name: 'Kind of shop' });

  await kind.click();
  await page.getByRole('option', { name: 'Florist' }).click();

  await expect(kind).toHaveAttribute('aria-valuetext', 'Florist');
});

test('drags', async ({ page }) => {
  await page.goto('/?example=packingqueue');
  // Each row's name, then what is in it. A row has no role, so it is found by its words.
  const rows = page.getByText(/^#\d+, /);
  await expect(rows).toHaveText([/^#4998, /, /^#4999, /]);

  await rows.first().dragTo(rows.last());

  await expect(rows).toHaveText([/^#4999, /, /^#4998, /]);
});

test('brings a control into view, and presses it where it then is', async ({ page }) => {
  await page.goto('/?shelf');
  const last = page.getByRole('status');
  const buttons = page.getByRole('button', { name: /^Reserve / });
  await expect(last).toHaveText('Nothing');
  const names = await buttons.evaluateAll(all => all.map(one => one.getAttribute('aria-label')!));
  expect(names.length).toBeGreaterThan(20);

  // Down past everything in view, back up, and down again. Each of these
  // has scrolled away by the time it is wanted, and still has its old box.
  for (const at of [names.length - 1, 0, 12, 1, names.length - 2]) {
    await page.getByRole('button', { name: names[at], exact: true }).click();
    await expect(last).toHaveText(names[at]!.replace('Reserve ', ''));
  }

  // Straight after a wheel, while the list is still moving.
  await buttons.nth(names.length - 2).hover();
  await page.mouse.wheel(0, -2000);
  await page.getByRole('button', { name: names[2], exact: true }).click();
  await expect(last).toHaveText(names[2]!.replace('Reserve ', ''));

  // And one that never scrolls, with the list's old boxes lying over it.
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(last).toHaveText('Nothing');
});

test('hovers, double clicks and asks for a menu', async ({ page }) => {
  await page.goto('/?example=tooltip');
  await page.getByRole('button', { name: 'Refund order' }).hover();
  await expect(page.getByRole('tooltip', { name: 'Refund order' })).toBeVisible();

  await page.goto('/?example=contextmenus');
  await page.getByRole('textbox', { name: 'Reply' }).dblclick();
  await expect(page.locator(':focus')).toHaveAttribute('data-gesso-field', 'Reply');
  await page.getByText(/^Chip on the rim/).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Mark as resolved' }).click();
  await expect(page.getByText(/^Chip on the rim/)).toContainText('Resolved');
});

test('presses a link inside a paragraph as a screen reader does', async ({ page }) => {
  // The run has no box, so there is nowhere for a pointer to go. The page
  // says to do this instead.
  await page.goto('/?shelf');

  await page.getByRole('link', { name: 'returns policy' }).dispatchEvent('click');

  await expect(page.getByRole('status')).toHaveText('Returns policy');
});

test('leaves the page’s own elements to Playwright', async ({ page }) => {
  // Native inputs over the canvas, beside a button drawn on it.
  await page.goto('/?example=islands');

  await page.locator('input[type=email]').fill('mai@example.com');
  await page.locator('input[type=password]').fill('speckled-mug');
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page.getByText('Signed in as mai@example.com')).toBeVisible();
});

test('reaches an app in a frame', async ({ page }) => {
  await page.goto('/?example=browsertests&frame');
  const app = page.frameLocator('iframe');

  await app.getByRole('textbox', { name: 'Your name' }).fill('Mai Tran');
  await app.getByRole('checkbox').check();
  await app.getByRole('button', { name: 'Join the waitlist' }).click();

  await expect(app.getByRole('status')).toHaveText('Mai Tran is number 4 on the waitlist, by text.');
});

test('will not press what the page itself covers', async ({ page }) => {
  await page.goto('/?example=browsertests');
  const texts = page.getByRole('checkbox');
  await texts.waitFor();
  await page.evaluate(() => {
    const banner = document.createElement('aside');
    banner.id = 'cookies';
    banner.style.cssText = 'position: fixed; inset: 0; background: white';
    document.body.append(banner);
  });

  await expect(texts.click({ timeout: 4000 })).rejects.toThrow(
    /would reach the page's own <aside id="cookies".*, which is over the canvas/
  );
  // Waited for, as a person would wait.
  await page.evaluate(() => void setTimeout(() => document.getElementById('cookies')!.remove(), 400));
  await texts.click();
  await expect(texts).toBeChecked();
});

test('lets go when a press opens one of the browser’s own dialogs', async ({ page }) => {
  await page.goto('/?example=browsertests');
  const texts = page.getByRole('checkbox');
  await texts.waitFor();
  await page.evaluate(() => document.querySelector('canvas')!.addEventListener('pointerup', () => alert('Sure?')));
  page.once('dialog', dialog => setTimeout(() => void dialog.accept(), 300));

  await texts.click();

  await expect(texts).toBeChecked();
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true });

  test('taps', async ({ page }) => {
    await page.goto('/?example=browsertests');
    const texts = page.getByRole('checkbox');

    await texts.tap();

    await expect(texts).toBeChecked();
  });
});
