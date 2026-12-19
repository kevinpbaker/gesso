import { percent, type UiChild } from 'gesso-core';
import { Link } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

import { findCustomer, juniper } from './sample';

/** The newest order that has left the studio, and so has a parcel to track. */
export const SHIPPED = juniper.orders.findLast(order => order.status === 'Shipped')!;

/** Where the parcel can be followed. The carrier is invented, on a domain that reaches nobody. */
export const TRACKING_URL = `https://track.example.com/${SHIPPED.number}`;

const SECTIONS = {
  Orders: `${juniper.orders.length} orders in the last 60 days`,
  Customers: `${juniper.customers.length} customers in ${new Set(juniper.customers.map(c => c.country)).size} countries`,
  Products: `${juniper.products.length} products on the shelf`
} as const;

type Section = keyof typeof SECTIONS;

// #region link
/**
 * The shop admin's header and one shipped order. The section links stay
 * inside the app; "Track parcel" asks the shell to open the carrier's
 * page; the invoice link is disabled until the order is delivered; the
 * help link draws its own content and keeps its label as the name.
 */
export function ShopLinks(): UiChild {
  const section = internalState<Section>('Orders');
  const customer = findCustomer(SHIPPED.customerId)?.name;

  return (
    <column gap={12} padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <row gap={18} y="center">
        {(Object.keys(SECTIONS) as Section[]).map(name => (
          <Link key={name} label={name} underline="none" onPress={() => (section.value = name)} />
        ))}
      </row>
      <text text={section} textStyle="title" />
      <text text={computed(() => SECTIONS[section.value])} color="textMuted" />
      <row gap={6} rowGap={4} y="center" flexWrap="wrap">
        <text text={`Order ${SHIPPED.id} for ${customer} has shipped.`} />
        <Link label="Track parcel" href={TRACKING_URL} underline="always" />
      </row>
      <Link label="Download invoice" disabled />
      <Link label="Help centre, opens in a new tab" href="https://help.example.com">
        <row gap={6} y="center">
          <text text="Help centre" color="controlAccent" />
          <text text="(new tab)" textStyle="bodySmall" color="textMuted" />
        </row>
      </Link>
    </column>
  );
}
// #endregion link
