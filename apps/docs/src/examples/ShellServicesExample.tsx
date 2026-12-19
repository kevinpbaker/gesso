import { percent, type UiChild } from 'gesso-core';
import { Button } from 'gesso-components';
import { computed, internalState, ShellService, Show, type ComponentContext, type Inputs } from 'gesso-framework';

import { findCustomer, formatMoney, juniper } from './sample';

/** The order the panel shares: the newest one in the shop. */
export const SHARED_ORDER = juniper.orders[juniper.orders.length - 1];

/** The address a teammate opens to see the order. */
export const ORDER_LINK = `https://shop.juniper.invalid/orders/${SHARED_ORDER.number}`;

// #region shell
/**
 * An order's share panel. The render worker has no clipboard, so
 * `copyText` asks the shell, and the promise says whether the text
 * landed, so the panel tells the truth when a browser refuses.
 */
export function ShareOrder(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const shell = ctx.inject(ShellService);
  const outcome = internalState<'copied' | 'refused' | null>(null);

  const copyLink = async () => {
    outcome.value = (await shell.copyText(ORDER_LINK)) ? 'copied' : 'refused';
  };

  return (
    <column gap={12} padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <column gap={4} padding={16} borderRadius={10} borderWidth={1} borderColor="border" backgroundColor="surface">
        <text text={`Order ${SHARED_ORDER.id}`} textStyle="title" />
        <text
          text={`${findCustomer(SHARED_ORDER.customerId)?.name}, ${formatMoney(SHARED_ORDER.totalCents)}, ${SHARED_ORDER.status}`}
          color="textMuted"
        />
        <text text={ORDER_LINK} textStyle="bodySmall" color="textMuted" />
      </column>
      <row gap={10} y="center">
        <Button label="Copy link" variant="filled" tone="accent" onClick={() => void copyLink()} />
        <Show when={computed(() => outcome.value !== null)}>
          {() => (
            <text
              text={computed(() =>
                outcome.value === 'copied' ? 'Link copied' : 'Could not copy. Select the link above instead.'
              )}
              color="textMuted"
            />
          )}
        </Show>
      </row>
    </column>
  );
}
// #endregion shell
