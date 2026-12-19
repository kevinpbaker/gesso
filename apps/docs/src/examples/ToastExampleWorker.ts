import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { PackOrder } from './ToastExample';

/** The render worker behind `<LiveExample id="toast" />`. */
renderRoot(exampleRoot(createComponent(PackOrder, {})));
