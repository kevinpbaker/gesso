import { LazyColumn, percent, scrollPosition, type UiChild, type UiVirtualWindow } from 'gesso-core';
import { Button } from 'gesso-components';
import { internalState } from 'gesso-framework';

import { STILL_EPOCH } from '../still';
import { findCustomer, formatMoney, formatShortDate, formatTime, juniper, pick, seeded } from './sample';

// #region source
/** The number of the first entry, and how many the feed starts with. */
export const FIRST_ENTRY = 1000;
export const STARTING_ENTRIES = 120;
/** How many arrive at each end when a button is pressed. */
export const NEWER = 3;
export const OLDER = 10;

/**
 * The height the window assumes for an entry it has not measured. The
 * entries wrap to one, two or three lines, so no one number is right;
 * a close one keeps the scrollbar steady.
 */
export const ESTIMATE = 58;

const MINUTE = 60 * 1000;

/**
 * Entry `number` of Juniper's activity feed, worked out from the number
 * alone: there is no array of entries. A real feed answers the same
 * question from the pages of records it has fetched.
 */
export function entryOf(number: number): { readonly when: string; readonly text: string } {
  const random = seeded(number);
  const at = STILL_EPOCH - (1130 - number) * 9 * MINUTE + Math.floor(random() * 5) * MINUTE;
  const order = pick(random, juniper.orders);
  const buyer = findCustomer(order.customerId);
  const customer = buyer?.name ?? 'A customer';
  const texts = [
    `${customer} placed order ${order.id}, ${formatMoney(order.totalCents)}`,
    `Order ${order.id} shipped to ${customer} in ${buyer?.city}`,
    `${customer} wrote to support: "${pick(random, juniper.conversations).subject}"`,
    `${pick(random, juniper.stockLevels).name} is down to its last few. The studio throws more this week.`,
    `${customer} booked a seat in ${pick(random, juniper.classes).title}`
  ];
  return { when: `${formatShortDate(at)}, ${formatTime(at)}`, text: pick(random, texts) };
}
// #endregion source

// #region feed
/**
 * Juniper's activity feed. Two cells are the whole data source: `count`
 * entries, the first of which is entry `first`. Newer entries change
 * only `count`. Older ones change what every index means, so `first`
 * is the list's `revision` too.
 */
export function ActivityFeed(): UiChild {
  const count = internalState(STARTING_ENTRIES);
  const first = internalState(FIRST_ENTRY);
  /** Where the list is scrolled to, in the screen's hands. */
  const at = internalState(0);
  /** The window, handed over once. It is read, never driven. */
  let view: UiVirtualWindow | null = null;

  const renderEntry = (index: number): UiChild => {
    const entry = entryOf(first.value + index);
    return (
      <column role="listitem" posInSet={index + 1} setSize={count} gap={2} paddingX={12} paddingY={8}>
        <text text={entry.when} textStyle="label" color="textMuted" />
        <text text={entry.text} textStyle="bodySmall" />
      </column>
    );
  };

  const list = LazyColumn(
    {
      role: 'list',
      label: 'Shop activity',
      width: percent(100),
      height: 220,
      count,
      revision: first,
      estimatedExtent: ESTIMATE,
      scrollY: at,
      modifiers: [scrollPosition({ onChange: offset => (at.value = offset.y) })],
      windowRef: window => (view = window),
      borderWidth: 1,
      borderColor: 'border',
      borderRadius: 8,
      backgroundColor: 'surface'
    },
    renderEntry
  );

  const showNewer = () => {
    count.value += NEWER;
  };

  /** Ten older entries above, and the reader kept on the entry they were reading. */
  const loadOlder = () => {
    if (view === null) {
      return;
    }
    const anchor = view.range.first;
    const into = at.value - view.offsetOf(anchor);
    first.value -= OLDER;
    count.value += OLDER;
    at.value = view.offsetOf(anchor + OLDER) + into;
  };

  /** Past the end on purpose: the offset is clamped, and `scrollPosition` writes back where it landed. */
  const jumpToNewest = () => {
    if (view !== null) {
      at.value = view.totalExtent();
    }
  };

  return (
    <column gap={12} padding={16} width={percent(100)} height={percent(100)}>
      <row gap={8} flexWrap="wrap">
        <Button label="Load older" variant="outlined" size="small" onClick={loadOlder} />
        <Button label={`Show ${NEWER} new`} variant="tonal" size="small" onClick={showNewer} />
        <Button label="Jump to newest" variant="plain" size="small" onClick={jumpToNewest} />
      </row>
      {list}
    </column>
  );
}
// #endregion feed
