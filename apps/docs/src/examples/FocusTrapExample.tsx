import { autoFocus, percent, type UiChild, type UiNode } from 'gesso-core';
import { Button, TextInput } from 'gesso-components';
import { computed, FocusService, internalState, Show, type ComponentContext, type Inputs } from 'gesso-framework';

import { findCustomer, formatMoney, juniper, type OrderStatus } from './sample';

/** A delivered order that a customer has asked to return. */
export const ORDER = juniper.orders.find(order => order.status === 'Delivered') ?? juniper.orders[0];

const CUSTOMER = findCustomer(ORDER.customerId)?.name ?? '';

const AUTO_FOCUS = autoFocus();

/**
 * An order in the shop's admin, with a refund that asks for a reason
 * first. While the refund panel is open the keyboard stays inside it.
 */
export function RefundOrder(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const focus = ctx.inject(FocusService);
  const open = internalState(false);
  const status = internalState<OrderStatus>(ORDER.status);
  const reason = internalState('');

  // #region trap
  let panel: UiNode | null = null;

  const close = (): void => {
    focus.releaseTrap();
    open.value = false;
  };

  const refundPanel = () => (
    <column
      ref={node => {
        if (node !== null && node !== panel) {
          panel = node;
          focus.trap(node);
        }
      }}
      role="dialog"
      label={`Refund ${ORDER.id}`}
      gap={10}
      padding={14}
      borderRadius={10}
      borderWidth={1}
      borderColor="border"
      backgroundColor="surface">
      <text text={`Refund ${formatMoney(ORDER.totalCents)} to ${CUSTOMER}`} textStyle="label" />
      <TextInput label="Reason" value={reason} onChange={text => (reason.value = text)} rootModifiers={[AUTO_FOCUS]} />
      <row gap={8}>
        <Button
          label="Confirm refund"
          variant="filled"
          tone="danger"
          onClick={() => {
            status.value = 'Refunded';
            close();
          }}
        />
        <Button label="Cancel" variant="outlined" onClick={close} />
      </row>
    </column>
  );
  // #endregion trap

  return (
    <column gap={12} padding={16} width={percent(100)} height={percent(100)} backgroundColor="background">
      <row gap={8} y="center">
        <column gap={2} flexGrow={1}>
          <text text={`${ORDER.id}, ${CUSTOMER}`} textStyle="label" />
          <text
            text={computed(() => `${formatMoney(ORDER.totalCents)}, ${status.value}`)}
            textStyle="bodySmall"
            color="textMuted"
          />
        </column>
        <Button
          label="Refund"
          variant="tonal"
          disabled={computed(() => status.value === 'Refunded')}
          onClick={() => (open.value = true)}
        />
        <Button label="Print label" variant="outlined" onClick={() => {}} />
      </row>
      <Show when={open}>{refundPanel}</Show>
    </column>
  );
}
