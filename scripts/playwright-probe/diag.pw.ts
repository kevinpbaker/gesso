import { test } from '@playwright/test';

test('when the init script runs in a frame', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { first?: Document; seen?: string[] };
    w.seen ??= [];
    w.first ??= document;
    w.seen.push(`init ${location.href} ${document.readyState}`);
    window.addEventListener('DOMContentLoaded', () =>
      w.seen!.push(`dcl ${location.href} same document: ${document === w.first}`)
    );
  });
  await page.goto('/?example=browsertests&frame');
  await page.waitForTimeout(2500);
  for (const frame of page.frames()) {
    console.log(
      'DIAG',
      frame.url(),
      JSON.stringify(
        await frame.evaluate(() => {
          const w = window as unknown as { first?: Document; seen?: string[] };
          return { seen: w.seen, same: w.first === document };
        })
      )
    );
  }
});
