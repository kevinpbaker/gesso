import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { PrototypeBoard } from './PrototypeStateExample';

/** The render worker behind `<LiveExample id="prototypestate" />`. */
renderRoot(exampleRoot(createComponent(PrototypeBoard, {})));
