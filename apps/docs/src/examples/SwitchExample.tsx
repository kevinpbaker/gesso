import { percent, type UiChild } from 'gesso-core';
import { Switch } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

// #region switch
/**
 * The shop's settings, which take effect as they are thrown. Holiday
 * mode turns new orders off and holds that switch disabled while it is
 * on; the storefront line under them follows both. The order emails
 * switch owns its own value.
 */
export function ShopSettings(): UiChild {
  const holiday = internalState(false);
  const orders = internalState(true);
  const storefront = computed(() =>
    holiday.value
      ? 'Storefront: closed for the holidays'
      : orders.value
        ? 'Storefront: open, orders ship in 2 to 3 days'
        : 'Storefront: browsing only'
  );

  return (
    <column gap={12} padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <Switch
        label="Holiday mode"
        checked={holiday}
        onChange={next => {
          holiday.value = next;
          if (next) {
            orders.value = false;
          }
        }}
      />
      <Switch label="Take new orders" checked={orders} disabled={holiday} onChange={next => (orders.value = next)} />
      <Switch label="Email me each new order" defaultChecked />
      <text text={storefront} textStyle="label" color="textMuted" />
    </column>
  );
}
// #endregion switch
