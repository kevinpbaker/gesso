import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { OrdersByDay } from './ComponentContextExample';

/** The render worker behind `<LiveExample id="componentcontext" />`. */
renderRoot(exampleRoot(createComponent(OrdersByDay, {})));
