import { percent, type UiChild } from 'gesso-core';
import { Button, ProgressBar } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

import { juniper } from './sample';

/** Today's orders: the last six in the sample shop. */
const TODAYS_ORDERS = juniper.orders.slice(-6).length;

// #region progress
/**
 * The packing bench. Packing has a size, six orders, so that bar has a
 * value and a `max`, and reports "2 of 6" rather than a fraction. The
 * stock import has not read its file yet, so it has no value and the
 * bar sweeps.
 */
export function PackingBench(): UiChild {
  const packed = internalState(2);
  const done = computed(() => packed.value === TODAYS_ORDERS);
  return (
    <column gap={16} padding={16} width={percent(100)} height={percent(100)}>
      <column gap={6}>
        <row gap={8}>
          <text text="Today's orders" textStyle="label" flexGrow={1} />
          <text
            text={computed(() => `${packed.value} of ${TODAYS_ORDERS} packed`)}
            textStyle="bodySmall"
            color="textMuted"
          />
        </row>
        <ProgressBar label="Orders packed" value={packed} max={TODAYS_ORDERS} width={percent(100)} />
      </column>
      <row gap={8}>
        <Button
          label="Pack next order"
          size="small"
          disabled={done}
          onClick={() => (packed.value = Math.min(TODAYS_ORDERS, packed.value + 1))}
        />
        <Button label="Start again" variant="outlined" size="small" onClick={() => (packed.value = 0)} />
      </row>
      <column gap={6}>
        <text text="Stock import" textStyle="label" />
        <ProgressBar label="Reading the stock file" width={percent(100)} />
        <text text="Reading the stock file" textStyle="bodySmall" color="textMuted" />
      </column>
    </column>
  );
}
// #endregion progress
