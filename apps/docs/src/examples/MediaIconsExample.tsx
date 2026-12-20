import { percent, type UiChild } from 'gesso-core';
import { Icon } from 'gesso-components';
import { Each } from 'gesso-framework';

import { findCustomer, formatShortDate, juniper, type Order } from './sample';

/** Paths on the 24-unit grid an icon set ships on. */
export const CHECK = 'M4 12.5 L9.5 18 L20 6';
export const TRUCK =
  'M2 6 H14 V16 H2 Z M14 10 H18.5 L22 13.5 V16 H14 M6 19 A1.5 1.5 0 1 0 6.01 19 M18 19 A1.5 1.5 0 1 0 18.01 19';

/** A shipped order, so two steps are done, one is under way and one is still to come: a muted check. */
export const ORDER: Order = juniper.orders.find(order => order.status === 'Shipped')!;

interface Step {
  readonly label: string;
  readonly path: string;
  readonly state: 'done' | 'now' | 'next';
}

export const STEPS: readonly Step[] = [
  { label: 'Paid', path: CHECK, state: 'done' },
  { label: 'Packed', path: CHECK, state: 'done' },
  { label: 'On its way', path: TRUCK, state: 'now' },
  { label: 'Delivered', path: CHECK, state: 'next' }
];

// #region icons
/**
 * An order's progress. Each icon names a palette colour, which is baked
 * into its raster, so a theme change above the card draws them again.
 * The two accent checks are one raster: same path, size and colour. The
 * muted check is the same path in another colour, so a raster of its own.
 */
export function OrderTracking(): UiChild {
  return (
    <column padding={16} width={percent(100)} height={percent(100)}>
      <column
        gap={12}
        padding={16}
        borderRadius="medium"
        borderWidth={1}
        borderColor="border"
        backgroundColor="surface">
        <column gap={2}>
          <text text={`Order ${ORDER.id}`} textStyle="title" />
          <text
            text={`${findCustomer(ORDER.customerId)?.name}, placed ${formatShortDate(ORDER.placedAt)}`}
            textStyle="bodySmall"
            color="textMuted"
          />
        </column>
        <Each of={STEPS} by={step => step.label}>
          {step => (
            <row gap={10} y="center">
              <Icon
                path={step.path}
                size={20}
                style="stroke"
                strokeWidth={2}
                color={step.state === 'next' ? 'textMuted' : 'controlAccent'}
              />
              <text text={step.label} textStyle={step.state === 'now' ? 'label' : 'body'} />
            </row>
          )}
        </Each>
      </column>
    </column>
  );
}
// #endregion icons
