/** What `buttons` says while only that `button` is down. */
const ALONE = [1, 4, 2];

/**
 * Hears the first press after the window was moved, which WebKit loses.
 *
 * The system moves the window, and keeps the release that ends the move
 * for itself. So WebKit takes the button for still being down, and by the
 * rule for a second button under a first it says the next press with a
 * `pointermove` and a `mousedown`, and no `pointerdown`. The canvas
 * listens for that one, and a person would have to press twice. Here a
 * `mousedown` of the only button down that no `pointerdown` came before
 * is given one.
 *
 * @returns what stops it.
 */
export function hearLostPresses(document: Document): () => void {
  let pointerId = 1;
  let heard = false;
  const onPointer = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse') pointerId = event.pointerId;
    if (event.type === 'pointerdown') heard = true;
  };
  const onMouseDown = (event: MouseEvent): void => {
    const lost = !heard && event.buttons === ALONE[event.button];
    if (lost) {
      const taken = event.target?.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          cancelable: true,
          composed: true,
          pointerId,
          pointerType: 'mouse',
          isPrimary: true,
          button: event.button,
          buttons: event.buttons,
          pressure: 0.5,
          clientX: event.clientX,
          clientY: event.clientY,
          screenX: event.screenX,
          screenY: event.screenY,
          altKey: event.altKey,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          shiftKey: event.shiftKey
        })
      );
      if (taken === false) event.preventDefault();
    }
    // The next press is judged by itself.
    heard = false;
  };
  document.addEventListener('pointerdown', onPointer, true);
  document.addEventListener('pointermove', onPointer, true);
  document.addEventListener('mousedown', onMouseDown, true);
  return () => {
    document.removeEventListener('pointerdown', onPointer, true);
    document.removeEventListener('pointermove', onPointer, true);
    document.removeEventListener('mousedown', onMouseDown, true);
  };
}
