import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { RetiredPlanters } from './HoldToConfirmExample';

/** The render worker behind `<LiveExample id="holdtoconfirm" />`. */
renderRoot(exampleRoot(createComponent(RetiredPlanters, {})));
