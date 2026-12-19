import { percent, type UiChild } from 'gesso-core';
import { Button, NavigationRail, type NavigationItem } from 'gesso-components';
import {
  computed,
  internalState,
  route,
  RouterOutlet,
  RouterService,
  to,
  type ComponentContext,
  type Inputs
} from 'gesso-framework';

import { juniper } from './sample';

/** Paid orders that nobody has packed yet. */
export const TO_PACK = juniper.orders.filter(order => order.status === 'Paid').length;
/** Support conversations still waiting on the shop. */
export const OPEN = juniper.conversations.filter(conversation => conversation.status === 'Open').length;

/**
 * Glyphs on a 24 grid, drawn for this page. A string is filled in the
 * row's text colour. Settings is an outline icon: two paths drawn as lines.
 */
const ICONS = {
  orders: 'M3 7l9-4 9 4v10l-9 4-9-4zm2 1.6v7.8l6 2.7v-7.8zm14 0l-6 2.7v7.8l6-2.7z',
  products: 'M5 5h11v3h2a3 3 0 0 1 0 6h-2v5H5zm11 5v2h2a1 1 0 0 0 0-2z',
  customers: 'M12 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM4 21a8 8 0 0 1 16 0z',
  inbox: 'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zm1 2v7h4l1 2h4l1-2h4V6z',
  studio: 'M4 20h16l-2-8H6zM9 11V5h6v6z',
  settings: {
    path: ['M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18z', 'M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6z'],
    style: 'stroke',
    strokeWidth: 1.5
  }
} as const;

/** One screen per destination: its title, and what is on it today. */
function screen(title: string, line: string) {
  return function ShopScreen(): UiChild {
    return (
      <column gap={6} padding={16}>
        <text text={title} textStyle="title" />
        <text text={line} textStyle="body" color="textMuted" textWrap="word" />
      </column>
    );
  };
}

// #region routes
/** A route per destination. The index sends a bare address on to the orders. */
export const Orders = route({ path: '/orders', component: screen('Orders', `${TO_PACK} paid orders to pack.`) });
export const Products = route({
  path: '/products',
  component: screen('Products', `${juniper.products.length} products on the shelf.`)
});
export const Customers = route({
  path: '/customers',
  component: screen('Customers', `${juniper.customers.length} customers.`)
});
export const Inbox = route({ path: '/inbox', component: screen('Inbox', `${OPEN} open conversations.`) });
export const Classes = route({
  path: '/studio/classes',
  component: screen('Classes', `${juniper.classes.length} classes this week.`)
});
export const Team = route({ path: '/studio/team', component: screen('Team', `${juniper.team.length} people.`) });
export const Settings = route({ path: '/settings', component: screen('Settings', 'Shipping, payments and tax.') });
const Index = route({ path: '/', component: screen('', ''), guard: () => to(Orders) });

export const RAIL_ROUTES = {
  routes: [Index, Orders, Products, Customers, Inbox, Classes, Team, Settings],
  notFound: Index
};
// #endregion routes

// #region rail
/** Declared once: a new array builds new rows. `to` is where a press goes. */
const ITEMS: readonly NavigationItem[] = [
  {
    key: 'orders',
    label: 'Orders',
    icon: ICONS.orders,
    badge: TO_PACK,
    badgeLabel: `${TO_PACK} to pack`,
    to: to(Orders)
  },
  { key: 'products', label: 'Products', icon: ICONS.products, to: to(Products) },
  { key: 'customers', label: 'Customers', icon: ICONS.customers, to: to(Customers) },
  { key: 'inbox', label: 'Inbox', icon: ICONS.inbox, badge: OPEN, badgeLabel: `${OPEN} open`, to: to(Inbox) },
  {
    key: 'studio',
    label: 'Studio',
    icon: ICONS.studio,
    defaultExpanded: true,
    items: [
      { key: 'classes', label: 'Classes', to: to(Classes) },
      { key: 'team', label: 'Team', to: to(Team) }
    ]
  },
  { key: 'settings', label: 'Settings', icon: ICONS.settings, to: to(Settings) }
];

/** Each destination's key and its route, for working out which is active. */
const PAGES = [
  { key: 'orders', route: Orders },
  { key: 'products', route: Products },
  { key: 'customers', route: Customers },
  { key: 'inbox', route: Inbox },
  { key: 'classes', route: Classes },
  { key: 'team', route: Team },
  { key: 'settings', route: Settings }
];

/**
 * Juniper's shop admin. The router owns where the application is, so
 * the rail is controlled: its `value` follows the url, and a press asks
 * the router to go to the item's `to`.
 */
export function ShopAdmin(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const router = ctx.inject(RouterService);
  const collapsed = internalState(false);
  const flags = PAGES.map(page => ({ key: page.key, active: router.isActive(page.route) }));
  const active = computed(read => flags.find(flag => read(flag.active))?.key ?? null);

  return (
    <row width={percent(100)} height={percent(100)} backgroundColor="background">
      <column backgroundColor="surface" y="stretch" x="start">
        <NavigationRail
          label="Shop"
          items={ITEMS}
          value={active}
          collapsed={collapsed}
          width={180}
          flexGrow={1}
          minHeight={0}
        />
      </column>
      <box width={1} backgroundColor="border" y="stretch" />
      <column flexGrow={1} minWidth={0} padding={8}>
        <row>
          <Button
            label={computed(() => (collapsed.value ? 'Show labels' : 'Hide labels'))}
            variant="plain"
            size="small"
            onClick={() => (collapsed.value = !collapsed.value)}
          />
        </row>
        <RouterOutlet />
      </column>
    </row>
  );
}
// #endregion rail
