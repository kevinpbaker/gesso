import { Constraints, percent, type UiChild, type UiLayoutProtocol } from 'gesso-core';
import { Each } from 'gesso-framework';

import { juniper } from './sample';

/** The eight most recent support conversations, each a card of its own height. */
export const THREADS = juniper.conversations.slice(0, 8);

const GAP = 12;
/** No column narrower than this: a narrow wall has fewer columns, not thinner ones. */
export const MIN_COLUMN = 150;

/** How many columns of at least `MIN_COLUMN` fit in a width. */
export function columnsFor(width: number): number {
  return Math.max(1, Math.floor((width + GAP) / (MIN_COLUMN + GAP)));
}

// #region masonry
/**
 * Masonry: as many columns as fit, and each card goes to the bottom of
 * the shortest one. Built once at module scope, so the `layout` prop
 * keeps one value and the node is not marked dirty on every render.
 */
export const masonry: UiLayoutProtocol = {
  name: 'masonry',
  layout(children, constraints) {
    const available = Number.isFinite(constraints.maxWidth) ? constraints.maxWidth : MIN_COLUMN;
    const columns = columnsFor(available);
    const width = (available - GAP * (columns - 1)) / columns;
    const heights: number[] = Array.from({ length: columns }, () => 0);
    for (const child of children) {
      const shortest = heights.indexOf(Math.min(...heights));
      const size = child.measure(new Constraints(width, width, 0, Infinity));
      child.place(shortest * (width + GAP), heights[shortest]);
      heights[shortest] += size.height + GAP;
    }
    return { width: available, height: Math.max(0, ...heights) - GAP };
  },
  explain(children, size) {
    const columns = columnsFor(size.width);
    return [`${columns} columns, ${GAP} px apart`, `${children.length} cards, each in the shortest column`];
  }
};
// #endregion masonry

/** The support board: open conversations as cards on a wall. */
export function SupportBoard(): UiChild {
  return (
    <scrollview width={percent(100)} height={percent(100)} padding={16}>
      <box layout={masonry} label="Board">
        <Each of={THREADS} by={thread => thread.id}>
          {thread => (
            <column
              role="group"
              label={thread.subject}
              gap={6}
              padding={12}
              borderRadius={8}
              borderWidth={1}
              borderColor="border"
              backgroundColor="surface">
              <text text={thread.subject} textStyle="label" />
              <text text={thread.messages[thread.messages.length - 1].body} textStyle="bodySmall" />
              <text text={`${thread.status} · ${thread.tags.join(', ')}`} textStyle="bodySmall" color="textMuted" />
            </column>
          )}
        </Each>
      </box>
    </scrollview>
  );
}
