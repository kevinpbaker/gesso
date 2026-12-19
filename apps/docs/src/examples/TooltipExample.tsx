import { percent, type UiChild } from 'gesso-core';
import { Button, Icon, Tooltip, tooltip } from 'gesso-components';
import type { ComponentContext, Inputs } from 'gesso-framework';

import { findCustomer, formatMoney, juniper } from './sample';

/** Order #4995: packed, and waiting for its label. */
export const ORDER = juniper.orders.find(order => order.id === '#4995')!;
const CUSTOMER = findCustomer(ORDER.customerId)!;

const PATHS = {
  print: 'M7 9 V3 H17 V9 M7 17 H4 V9 H20 V17 H17 M7 14 H17 V21 H7 Z',
  email: 'M3 5 H21 V19 H3 Z M3 5 L12 13 L21 5',
  refund: 'M9 5 L4 10 L9 15 M4 10 H15 a5 5 0 0 1 0 10 H11'
};

// #region tooltip
/**
 * An order row whose actions are icons, so each says its name in a
 * tooltip. The modifier is built once, in the body, and goes on the
 * button through `rootModifiers`. The status badge is not a control,
 * so it takes the `Tooltip` component around it instead.
 */
export function OrderRow(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const printTip = tooltip(ctx, { text: 'Print shipping label' });
  const emailTip = tooltip(ctx, { text: `Email ${CUSTOMER.name}` });
  const refundTip = tooltip(ctx, { text: 'Refund order', placement: 'bottom' });

  return (
    <column gap={12} padding={20} width={percent(100)} height={percent(100)} y="center">
      <row gap={10} y="center" width={percent(100)}>
        <column gap={2} flexGrow={1}>
          <text text={`Order ${ORDER.id}`} textStyle="title" />
          <text text={`${CUSTOMER.name}, ${formatMoney(ORDER.totalCents)}`} textStyle="body" color="textMuted" />
        </column>
        <Tooltip text="Packed and waiting for its label" placement="bottom">
          <box padding={6} borderRadius={4} backgroundColor="controlBackground">
            <text text={ORDER.status} textStyle="label" />
          </box>
        </Tooltip>
      </row>
      <row gap={4}>
        <Button label="Print shipping label" variant="plain" rootModifiers={[printTip]}>
          <Icon path={PATHS.print} style="stroke" size={20} />
        </Button>
        <Button label={`Email ${CUSTOMER.name}`} variant="plain" rootModifiers={[emailTip]}>
          <Icon path={PATHS.email} style="stroke" size={20} />
        </Button>
        <Button label="Refund order" variant="plain" tone="danger" rootModifiers={[refundTip]}>
          <Icon path={PATHS.refund} style="stroke" size={20} />
        </Button>
      </row>
    </column>
  );
}
// #endregion tooltip
