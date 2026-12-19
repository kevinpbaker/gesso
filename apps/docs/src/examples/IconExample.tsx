import { percent, type UiChild } from 'gesso-core';
import { Icon } from 'gesso-components';
import { Each } from 'gesso-framework';

import { formatShortDate, juniper } from './sample';

// #region paths
/**
 * The paths, on the usual 24-unit grid. The four steps are line icons,
 * drawn with `style="stroke"`. The clock and the warning are solid, and
 * their hands and mark are holes, which `fillRule="evenodd"` cuts out.
 */
const PATHS = {
  paid: 'M4 12.5 L9.5 18 L20 6',
  packed: 'M3 7 L12 3 L21 7 L21 17 L12 21 L3 17 Z M3 7 L12 11 L21 7 M12 11 L12 21',
  shipped: 'M2 6 H14 V16 H2 Z M14 10 H18 L21 13 V16 H14 M5 18 a2 2 0 1 0 4 0 a2 2 0 1 0 -4 0',
  delivered: 'M3 11 L12 4 L21 11 M5 10 V20 H19 V10',
  clock: 'M12 2 a10 10 0 1 0 0 20 a10 10 0 1 0 0 -20 Z M11 6 H13 V11.4 L16.5 13.4 L15.5 15.1 L11 12.6 Z',
  warning: 'M12 2 L23 21 H1 Z M11 9 H13 V15 H11 Z M11 17 H13 V19 H11 Z'
};
// #endregion paths

const ORDER = juniper.orders.find(order => order.status === 'Packed') ?? juniper.orders[0];
const LOW = juniper.stockLevels.filter(level => level.state === 'Low').slice(0, 2);

const STEPS = [
  { name: 'Paid', path: PATHS.paid, done: true },
  { name: 'Packed', path: PATHS.packed, done: true },
  { name: 'Shipped', path: PATHS.shipped, done: false },
  { name: 'Delivered', path: PATHS.delivered, done: false }
];

// #region icons
/**
 * An order's progress, where each icon sits beside its word and so is
 * decorative, and the stock list, where the warning icon is the only
 * thing that says a product is low, so it has a `label`.
 */
export function OrderProgress(): UiChild {
  return (
    <column gap={16} padding={16} width={percent(100)} height={percent(100)}>
      <row gap={6} y="center">
        <Icon path={PATHS.clock} fillRule="evenodd" size={16} color="textMuted" />
        <text text={`Order ${ORDER.id}, placed ${formatShortDate(ORDER.placedAt)}`} textStyle="label" />
      </row>
      <row gap={16} flexWrap="wrap" rowGap={8}>
        <Each of={STEPS} by={step => step.name}>
          {step => (
            <row gap={6} y="center">
              <Icon path={step.path} style="stroke" size={20} color={step.done ? 'controlAccent' : 'textMuted'} />
              <text text={step.name} textStyle="bodySmall" color={step.done ? 'text' : 'textMuted'} />
            </row>
          )}
        </Each>
      </row>
      <Each of={LOW} by={level => level.productId}>
        {level => (
          <row gap={8} y="center">
            <Icon path={PATHS.warning} fillRule="evenodd" label="Low stock" size={16} color="danger" />
            <text text={`${level.name}, ${level.onHand} left`} textStyle="body" />
          </row>
        )}
      </Each>
    </column>
  );
}
// #endregion icons
