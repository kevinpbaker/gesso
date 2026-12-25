import { test as plain, type Frame, type Locator } from '@playwright/test';

const variants: Record<string, (field: Locator, frame: Frame) => Promise<unknown>> = {
  single: field => field.evaluate(e => (e as HTMLElement).focus({ preventScroll: true })),
  windowFirst: field =>
    field.evaluate(e => {
      window.focus();
      (e as HTMLElement).focus({ preventScroll: true });
    }),
  parentFrameElement: field =>
    field.evaluate(e => {
      (window.frameElement as HTMLElement | null)?.focus();
      (e as HTMLElement).focus({ preventScroll: true });
    }),
  playwrights: field => field.focus(),
  synthetic: field =>
    field.evaluate(e => {
      e.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    }),
  press: async (field, frame) => {
    const box = (await field.boundingBox())!;
    await frame.page().mouse.click(box.x + 20, box.y + box.height / 2);
  }
};
for (const framed of [false, true]) {
  for (const [name, run] of Object.entries(variants)) {
    plain(`${framed ? 'frame' : 'top'} ${name}`, async ({ page }) => {
      await page.goto(`/?example=browsertests${framed ? '&frame' : ''}`);
      const scope = framed ? page.frameLocator('iframe') : page;
      const field = scope.locator('[data-gesso-semantics] [role=textbox]').first();
      await field.waitFor({ state: 'attached' });
      await page.waitForTimeout(1500);
      const frame = page.frames().at(-1)!;
      await frame.evaluate(() => {
        const w = window as unknown as { log: string[] };
        w.log = [];
        const t0 = performance.now();
        const say = (e: Element | null): string =>
          e === null ? 'null' : `${e.tagName}${e.hasAttribute('data-gesso-editing') ? '*' : ''}`;
        for (const type of ['focus', 'blur', 'focusin', 'focusout']) {
          window.addEventListener(
            type,
            e =>
              w.log.push(
                `${Math.round(performance.now() - t0)} ${type} ${e.target === window ? 'WIN' : e.target === document ? 'DOC' : say(e.target as Element)} active=${say(document.activeElement)} has=${document.hasFocus()}`
              ),
            true
          );
        }
        w.log.push(`start active=${say(document.activeElement)} has=${document.hasFocus()}`);
      });
      await run(field, frame);
      await page.waitForTimeout(1500);
      await page.keyboard.insertText('Mai');
      await page.waitForTimeout(700);
      console.log(
        `DIAG ${framed ? 'frame' : 'top'} ${name}: `,
        JSON.stringify(
          await frame.evaluate(() => ({
            log: (window as unknown as { log: string[] }).log,
            active: document.activeElement?.outerHTML.slice(0, 60),
            has: document.hasFocus(),
            fields: [...document.querySelectorAll('[data-gesso-editing]')].map(e => e.getAttribute('aria-label')),
            text: document.querySelector('[data-gesso-semantics] [role=textbox]')?.textContent
          })),
          null,
          1
        )
      );
    });
  }
}
