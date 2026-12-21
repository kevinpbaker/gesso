import { BehaviorSubject, map } from 'rxjs';

import { Button, Column, percent, Row, Text } from '../../packages/core/src/index.ts';
import { renderRoot } from '../../packages/framework/src/index.ts';

/**
 * The probe's screen: the Electrobun scaffold's, reduced to what the
 * check presses. A count, and two buttons centred in the window, so a
 * resize moves them both and the driver knows where they belong: the
 * pair's middle is the window's.
 */
const count = new BehaviorSubject(0);

renderRoot(
  Column(
    { x: 'center', y: 'center', gap: 16, width: percent(100), height: percent(100), backgroundColor: '#f4f4f4' },
    Text({ text: count.pipe(map(value => `count ${value}`)), fontSize: 24 }),
    Row(
      { gap: 10 },
      Button({ text: 'Count', onClick: () => count.next(count.value + 1) }),
      Button({ text: 'Other', onClick: () => count.next(count.value + 100) })
    )
  )
);
