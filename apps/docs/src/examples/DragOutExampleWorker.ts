import { createComponent, renderRoot } from 'gesso-framework';
import { DragOut } from './DragOutExample';
import { exampleRoot } from './ExampleRoot';

/** The render worker behind `<LiveExample id="dragout" />`. */
renderRoot(exampleRoot(createComponent(DragOut, {})));
