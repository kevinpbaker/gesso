import { island, type IslandToken } from 'gesso-framework';

/** What the part of a window that moves it says back: it was pressed twice, on a system that leaves that to the page. */
export type WindowDragEvent = 'doublePress';

/** The part of a page that moves its window. `WindowTitleBar` places it, and `windowDragIsland` makes it. */
export const WindowDrag: IslandToken<Record<string, never>, WindowDragEvent> = island<
  Record<string, never>,
  WindowDragEvent
>('gesso:window-drag');
