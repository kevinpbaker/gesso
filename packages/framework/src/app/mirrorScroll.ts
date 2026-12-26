/** Marks an element of the mirror that scrolls; see `MirrorScroller`. */
export const SCROLLER_ATTRIBUTE = 'data-gesso-scroll';

/**
 * Whether a `scroll` event is one of the mirror's elements, which moves
 * nothing anyone sees. For whatever listens to every scroll of the page
 * to learn where the canvas has gone: a scrolled list would have it
 * measure the canvas on every frame.
 */
export function isMirrorScroll(event: Event): boolean {
  const target = event.target as { hasAttribute?: (name: string) => boolean } | null;
  return typeof target?.hasAttribute === 'function' && target.hasAttribute(SCROLLER_ATTRIBUTE);
}
