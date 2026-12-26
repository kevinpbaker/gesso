/** How tall `WindowTitleBar` is unless it is told, in the application's pixels. */
export const TITLE_BAR_HEIGHT = 36;

/** How tall a Mac's own title bar is, whose buttons sit in its middle. */
const MAC_TITLE_BAR = 28;

/**
 * What to make a window with whose page draws its title bar, for
 * `new BrowserWindow`:
 *
 *   new BrowserWindow({ title: 'Juniper Stock', ...drawnTitleBar(), frame, url, rpc });
 *
 * The system's title bar goes. A Mac's three buttons stay, over the
 * page, moved down to the middle of a bar this tall; Windows and Linux
 * have none left, and `WindowTitleBar` draws them. The window can still
 * be resized by its edges.
 */
export function drawnTitleBar(height: number = TITLE_BAR_HEIGHT): {
  readonly titleBarStyle: 'hiddenInset';
  readonly trafficLightOffset: { readonly x: number; readonly y: number };
} {
  return { titleBarStyle: 'hiddenInset', trafficLightOffset: { x: 0, y: Math.max(0, (height - MAC_TITLE_BAR) / 2) } };
}
