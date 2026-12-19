import { createComponent, renderRoot } from 'gesso-framework';
import { CheckoutOptions } from './CheckboxExample';
import { exampleRoot } from './ExampleRoot';

/** The render worker behind `<LiveExample id="checkbox" />`. */
renderRoot(exampleRoot(createComponent(CheckoutOptions, {})));
