import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { ProductEditor } from './UsingComponentsExample';

/** The render worker behind `<LiveExample id="usingcomponents" />`. */
renderRoot(exampleRoot(createComponent(ProductEditor, {})));
