import { concat, from, interval, map, take, throwError } from 'rxjs';

import { createComponent, renderRoot } from 'gesso-framework';

import { isStill } from '../still';
import { exampleRoot } from './ExampleRoot';
import { PaymentsDashboard, TODAYS_PAYMENTS } from './ErrorPathsExample';

/**
 * The render worker behind `<LiveExample id="errorpaths" />`.
 *
 * The payments API is played here: three paid orders, two seconds
 * apart, then the stream fails. A still frame gets all three and the
 * failure at once, so a screenshot shows the tile in its stopped state.
 */
const failure = throwError(() => new Error('The payments API closed the stream.'));
const payments = isStill()
  ? concat(from(TODAYS_PAYMENTS), failure)
  : concat(
      interval(2000).pipe(
        take(TODAYS_PAYMENTS.length),
        map(index => TODAYS_PAYMENTS[index])
      ),
      failure
    );

renderRoot(exampleRoot(createComponent(PaymentsDashboard, { feed: { payments } })));
