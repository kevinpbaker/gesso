import { percent, type UiChild } from 'gesso-core';
import { Button, PanelGroup } from 'gesso-components';
import { computed, Each, internalState } from 'gesso-framework';

import { findCustomer, findProduct, formatMoney, juniper } from './sample';

const RECENT = juniper.orders.slice(-8).reverse();
const ORDER = RECENT[0];
const CUSTOMER = findCustomer(ORDER.customerId);

function OrderList(): UiChild {
  return (
    <column gap={6} padding={10} width={percent(100)} height={percent(100)} backgroundColor="surface">
      <Each of={RECENT} by={order => order.id}>
        {order => <text text={`${order.id}  ${order.status}`} textStyle="bodySmall" maxLines={1} />}
      </Each>
    </column>
  );
}

function OrderDetail(): UiChild {
  return (
    <column gap={6} padding={12} width={percent(100)} height={percent(100)}>
      <text text={`Order ${ORDER.id}`} textStyle="label" />
      <Each of={ORDER.lines} by={line => line.productId}>
        {line => (
          <text
            text={`${line.quantity} × ${findProduct(line.productId)?.name}, ${formatMoney(line.unitPriceCents)}`}
            textStyle="bodySmall"
          />
        )}
      </Each>
    </column>
  );
}

function Activity(): UiChild {
  return (
    <column gap={4} padding={10} width={percent(100)} height={percent(100)} backgroundColor="surface">
      <text text={`${ORDER.status} by the shipping team`} textStyle="bodySmall" color="textMuted" />
      <text text={`Paid, ${formatMoney(ORDER.totalCents)}`} textStyle="bodySmall" color="textMuted" />
    </column>
  );
}

function CustomerPanel(): UiChild {
  return (
    <column gap={4} padding={10} width={percent(100)} height={percent(100)} backgroundColor="surface">
      <text text={CUSTOMER?.name ?? ''} textStyle="label" />
      <text text={CUSTOMER?.city ?? ''} textStyle="bodySmall" color="textMuted" />
    </column>
  );
}

// #region panel-group
/**
 * The shop's order desk: the order list, the open order with its
 * activity under it (a second group inside the first), and the
 * customer. The app owns the sizes and which panels are folded away.
 */
export function OrderDesk(): UiChild {
  const sizes = internalState<Readonly<Record<string, number>>>({});
  const collapsed = internalState<readonly string[]>([]);
  const listShown = computed(() => !collapsed.value.includes('orders'));
  const toggleList = () => {
    const keys = collapsed.value;
    collapsed.value = keys.includes('orders') ? keys.filter(key => key !== 'orders') : [...keys, 'orders'];
  };
  return (
    <column gap={10} padding={16} width={percent(100)} height={percent(100)}>
      <Button
        label={computed(() => (listShown.value ? 'Hide orders' : 'Show orders'))}
        variant="outlined"
        size="small"
        selfX="start"
        onClick={toggleList}
      />
      <box flexGrow={1} minHeight={0} borderColor="border" borderWidth={1} borderRadius={8} overflow="hidden">
        <PanelGroup
          sizes={sizes}
          onSizesChange={next => (sizes.value = next)}
          collapsed={collapsed}
          onCollapsedChange={next => (collapsed.value = next)}
          panels={[
            { key: 'orders', label: 'Orders', content: <OrderList />, defaultSize: 130, collapsible: true },
            {
              key: 'main',
              fill: true,
              content: (
                <PanelGroup
                  direction="column"
                  panels={[
                    { key: 'order', content: <OrderDetail />, fill: true },
                    {
                      key: 'activity',
                      label: 'Activity',
                      content: <Activity />,
                      defaultSize: 80,
                      minSize: 60,
                      collapsible: true
                    }
                  ]}
                />
              )
            },
            {
              key: 'customer',
              label: 'Customer',
              content: <CustomerPanel />,
              defaultSize: 120,
              minSize: 90,
              maxSize: 200
            }
          ]}
        />
      </box>
    </column>
  );
}
// #endregion panel-group
