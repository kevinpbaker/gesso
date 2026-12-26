import { createApp } from '../../packages/framework/src/index.ts';

/**
 * The page half of `check-webkitgtk-a11y.ts`: the Electrobun scaffold's
 * shell, without Electrobun. The same options as its `src/view/main.ts`
 * that touch keys and the mirror (a render worker, `pageKeys`), so a key
 * reaches the app by the path it takes in a native window.
 *
 * `a11yProbe` is what the driver reads: the count the buttons change,
 * what holds the page's focus, and where the mirror put each button.
 */
const shell = createApp({
  // Two screens: the buttons, and one that scrolls (`?screen=scroll`).
  renderWorker: () =>
    location.search === '?screen=scroll'
      ? new Worker(new URL('./scroll.ts', import.meta.url), { type: 'module' })
      : new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
  pageKeys: true,
  onError: (message, stack, source) => console.error(`[gesso ${source}] ${message}`, stack)
});
shell.mount(document.getElementById('app')!);

const mirror = (): HTMLElement | null => document.querySelector('[data-gesso-semantics]');
const buttons = (): HTMLElement[] => [...(mirror()?.querySelectorAll<HTMLElement>('[role="button"]') ?? [])];

(globalThis as { a11yProbe?: unknown }).a11yProbe = {
  ready: (): boolean => buttons().length === 2 && buttons().every(button => button.getBoundingClientRect().width > 0),
  read: (): string =>
    JSON.stringify({
      count: countText(),
      focused: document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName ?? null,
      width: innerWidth,
      height: innerHeight,
      buttons: buttons().map(button => {
        const box = button.getBoundingClientRect();
        return { name: button.getAttribute('aria-label'), x: box.x, y: box.y, width: box.width, height: box.height };
      })
    }),
  shows: (name: string): boolean => named(name) !== null,
  scrolled: (): string =>
    JSON.stringify({
      focused: document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName ?? null,
      boxes: ['Lines', 'Orders', 'Line 35'].map(name => {
        const box = named(name)?.getBoundingClientRect();
        return { name, x: box?.x, y: box?.y, width: box?.width, height: box?.height };
      })
    })
};

const named = (name: string): HTMLElement | null =>
  mirror()?.querySelector<HTMLElement>(`[aria-label="${name}"]`) ?? null;

/** The count, which the mirror carries as the first record's text. */
function countText(): string | null {
  for (const element of mirror()?.querySelectorAll<HTMLElement>('*') ?? []) {
    if (element.getAttribute('role') === null && /^count \d+$/.test(element.textContent ?? '')) {
      return element.textContent!.slice('count '.length);
    }
  }
  return null;
}
