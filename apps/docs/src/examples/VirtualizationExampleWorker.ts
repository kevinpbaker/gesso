import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { PaymentLog } from './VirtualizationExample';

/** The render worker behind `<LiveExample id="virtualization" />`. */
renderRoot(exampleRoot(createComponent(PaymentLog, {})));
