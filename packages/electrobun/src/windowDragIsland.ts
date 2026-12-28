import { provideIsland, type IslandRegistration } from 'gesso-framework';

import { hearLostPresses } from './lostPress';
import { WindowDrag } from './windowDrag';

/** The class Electrobun looks for under a press, and gives its style to for WebView2 to find. */
const DRAG_CLASS = 'electrobun-webkit-app-region-drag';

/**
 * The page's half of a title bar the application draws: an element with
 * nothing in it, over the part of the canvas that moves the window.
 * Register it where the page makes its shell:
 *
 *   createApp({ islands: [windowDragIsland], … })
 *
 * It has to be an element, because each system asks the page's DOM where
 * the window may be dragged from. WebView2 asks before a press, so that
 * Windows can do all it does for a title bar: snapping, a double click,
 * the menu a right click opens. It knows an element's box and not what
 * is drawn over it. So while a menu or a dialog covers a part of the
 * bar, the element is no longer a title bar to Windows, and the part
 * that shows moves the window by Electrobun's own script, as it does in
 * WebKit all the time.
 */
export const windowDragIsland: IslandRegistration = provideIsland(WindowDrag, {
  create(_props, { document, emit }) {
    const element = document.createElement('div');
    // What Electrobun's script reads when the class is off. The class alone gives the style WebView2 reads.
    element.style.setProperty('--electrobun-app-region', 'drag');
    const follow = (): void => {
      // As the island host cuts an element, and as it lets presses through one.
      const whole = element.style.clipPath === '' && element.style.pointerEvents !== 'none';
      element.classList.toggle(DRAG_CLASS, whole);
    };
    const observer = new MutationObserver(follow);
    observer.observe(element, { attributes: true, attributeFilter: ['style'] });
    follow();
    const unhear = hearLostPresses(document);
    const isLinux = /Linux/.test(document.defaultView?.navigator.userAgent ?? '');
    element.addEventListener('mousedown', event => {
      if (event.button !== 0) return;
      // Keeps the keyboard where it is, as a title bar does.
      event.preventDefault();
      // macOS and Windows answer a second press themselves. Electrobun would start another move for it here.
      if (isLinux && event.detail === 2) {
        event.stopPropagation();
        emit('doublePress');
      }
    });
    return {
      element,
      dispose: () => {
        observer.disconnect();
        unhear();
      }
    };
  }
});
