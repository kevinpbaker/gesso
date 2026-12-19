import { focusRing, percent, type UiChild, type UiSemanticState } from 'gesso-core';
import { Icon } from 'gesso-components';
import { computed, Each, internalState } from 'gesso-framework';

import { formatMoney, juniper, type Product } from './sample';

/** The bowls on the shop's shelf, in catalogue order. */
export const BOWLS: readonly Product[] = juniper.products.filter(product => product.category === 'Bowls');

const STAR = 'M12 2.5 L14.9 8.6 L21.5 9.4 L16.6 13.9 L17.9 20.5 L12 17.2 L6.1 20.5 L7.4 13.9 L2.5 9.4 L9.1 8.6 Z';

const RING = focusRing();

/**
 * The shop's bowl shelf: a list with one tab stop, rows that light up
 * under the pointer, and a small star on each row that saves a bowl
 * for later without choosing it.
 */
export function BowlShelf(): UiChild {
  const chosenId = internalState(BOWLS[0].id);
  const hoveredId = internalState('');
  const starred = internalState<readonly string[]>([]);
  const isStarred = (bowl: Product) => starred.value.includes(bowl.id);
  const chosen = computed(() => BOWLS.find(bowl => bowl.id === chosenId.value) ?? BOWLS[0]);

  const step = (by: number) => {
    const index = BOWLS.findIndex(bowl => bowl.id === chosenId.value);
    chosenId.value = BOWLS[Math.min(BOWLS.length - 1, Math.max(0, index + by))].id;
  };

  // #region row
  /**
   * One bowl. The row's own handlers hear a press on any of its
   * children, because the press bubbles up from the text the hit test
   * found. The star stops its press, so starring a bowl does not also
   * choose it, and `hitSlop` gives a 20 pixel star a 44 pixel target.
   */
  const row = (bowl: Product) => (
    <row
      gap={8}
      paddingX={10}
      paddingY={8}
      y="center"
      cursor="pointer"
      backgroundColor={computed(() =>
        bowl.id === chosenId.value
          ? 'selectionBackground'
          : bowl.id === hoveredId.value
            ? 'controlBackgroundHovered'
            : 'surface'
      )}
      onClick={() => (chosenId.value = bowl.id)}
      onPointerEnter={() => (hoveredId.value = bowl.id)}
      onPointerLeave={() => (hoveredId.value = hoveredId.value === bowl.id ? '' : hoveredId.value)}>
      <text text={bowl.name} flexGrow={1} maxLines={1} />
      <text text={formatMoney(bowl.priceCents)} textStyle="bodySmall" color="textMuted" />
      <button
        label={`Star ${bowl.name}`}
        width={20}
        height={20}
        hitSlop={12}
        states={computed(() => (isStarred(bowl) ? (['pressed'] as UiSemanticState[]) : []))}
        modifiers={[RING]}
        onClick={event => {
          event.stopPropagation();
          const list = starred.value;
          starred.value = list.includes(bowl.id) ? list.filter(id => id !== bowl.id) : [...list, bowl.id];
        }}>
        <Icon
          path={STAR}
          size={20}
          style={computed(() => (isStarred(bowl) ? 'fill' : 'stroke'))}
          color={computed(() => (isStarred(bowl) ? 'controlAccent' : 'textMuted'))}
        />
      </button>
    </row>
  );
  // #endregion row

  return (
    <column gap={12} padding={16} width={percent(100)} height={percent(100)} backgroundColor="background">
      <column
        focusable
        label="Bowls"
        borderRadius={8}
        borderWidth={1}
        borderColor="border"
        overflow="hidden"
        modifiers={[RING]}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            step(event.key === 'ArrowDown' ? 1 : -1);
          }
        }}>
        <Each of={BOWLS} by={bowl => bowl.id}>
          {row}
        </Each>
      </column>
      <column gap={2}>
        <text text={computed(() => chosen.value.name)} textStyle="label" />
        <text
          text={computed(() => `${chosen.value.glaze} glaze, ${chosen.value.stock} on the shelf`)}
          textStyle="bodySmall"
          color="textMuted"
        />
      </column>
    </column>
  );
}
