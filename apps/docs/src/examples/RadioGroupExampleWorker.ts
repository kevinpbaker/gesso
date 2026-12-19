import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { CheckoutChoices } from './RadioGroupExample';

/** The render worker behind `<LiveExample id="radiogroup" />`. */
renderRoot(exampleRoot(createComponent(CheckoutChoices, {})));
