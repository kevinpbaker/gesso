import { percent, type UiChild, type UiNode } from 'gesso-core';
import { computed, Each, internalState, ScrollService, type ComponentContext, type Inputs } from 'gesso-framework';

import { formatShortDate, formatWeekday, juniper } from './sample';

/** The last fortnight of orders, oldest first, one bar a day. */
export const DAYS = juniper.ordersPerDay.slice(-14);

/** The same days newest first, as the list shows them. */
const NEWEST_FIRST = [...DAYS].reverse();

const BUSIEST = Math.max(...DAYS.map(day => day.orders));

/** The name a day's row is announced by, and found by in the spec. */
export function dayName(day: number): string {
  return `${formatWeekday(day)} ${formatShortDate(day)}`;
}

/**
 * Orders per day: press or drag along the bars to choose a day, and
 * the list below scrolls to it.
 */
export function OrdersByDay(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const scroll = ctx.inject(ScrollService);
  const rows = new Map<number, UiNode>();
  const chosen = internalState(DAYS[DAYS.length - 1].day);
  // #region bounds
  const strip = ctx.bounds();
  const choose = (x: number): void => {
    const fraction = (x - strip.value.x) / strip.value.width;
    const index = Math.min(DAYS.length - 1, Math.max(0, Math.floor(fraction * DAYS.length)));
    chosen.value = DAYS[index].day;
  };
  // #endregion bounds
  // #region effect
  ctx.effect(chosen, day => {
    const row = rows.get(day);
    if (row !== undefined) {
      scroll.scrollIntoView(row);
    }
  });
  // #endregion effect

  return (
    <column gap={12} padding={16} width={percent(100)} height={percent(100)}>
      <text text="Orders per day" textStyle="title" />
      <row
        modifiers={[strip.modifier]}
        role="image"
        label="Orders per day, last 14 days"
        height={72}
        flexShrink={0}
        gap={4}
        y="end"
        onPointerDown={event => choose(event.x)}
        onPanMove={event => choose(event.x)}>
        <Each of={DAYS} by="day">
          {day => (
            <box
              flexGrow={1}
              flexBasis={0}
              height={percent((day.orders / BUSIEST) * 100)}
              borderRadius={3}
              backgroundColor={computed(() => (chosen.value === day.day ? 'primary' : 'border'))}
            />
          )}
        </Each>
      </row>
      <scrollview role="list" label="Days" flexGrow={1} flexShrink={1} minHeight={0} gap={2}>
        <Each of={NEWEST_FIRST} by="day">
          {day => (
            <row
              ref={node => (node === null ? rows.delete(day.day) : rows.set(day.day, node))}
              role="listitem"
              label={dayName(day.day)}
              gap={12}
              padding={8}
              borderRadius={6}
              backgroundColor={computed(() => (chosen.value === day.day ? 'selectionBackground' : 'surface'))}>
              <text text={dayName(day.day)} textStyle="body" flexGrow={1} />
              <text
                text={day.orders === 1 ? '1 order' : `${day.orders} orders`}
                textStyle="bodySmall"
                color="textMuted"
              />
            </row>
          )}
        </Each>
      </scrollview>
    </column>
  );
}
