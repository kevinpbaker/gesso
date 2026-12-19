import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { MugWithCart, WheelClipResolver } from './MediaVideoExample';

/**
 * The render worker behind `<LiveExample id="mediavideo" />`.
 *
 * The resolver is declared in the worker entry, because it is a
 * function and no function crosses a `postMessage`.
 */
renderRoot(exampleRoot(createComponent(MugWithCart, {}))).useMedia({ videoResolver: new WheelClipResolver() });
