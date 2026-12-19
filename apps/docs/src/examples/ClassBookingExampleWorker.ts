import { createComponent, renderRoot } from 'gesso-framework';
import { ClassBooking } from './ClassBookingExample';
import { exampleRoot } from './ExampleRoot';

/** The render worker behind `<LiveExample id="classbooking" />`. */
renderRoot(exampleRoot(createComponent(ClassBooking, {})));
