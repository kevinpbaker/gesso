import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { Shelf } from './InputsOutputsExample';

/** The render worker behind `<LiveExample id="inputsoutputs" />`. */
renderRoot(exampleRoot(createComponent(Shelf, {})));
