import { map, type Observable } from 'rxjs';

import type { ComponentContext, RowHeading } from 'gesso-framework';
import { Row, Text, type UiColorValue, type UiElement } from 'gesso-core';

import { CHEVRON_DOWN, CHEVRON_RIGHT, chevron } from './chevron';
import { wordNow } from './messages';

/** What the heading of a group of rows says, in either grid. */
export interface HeadingText {
  /** What the group is called, as drawn. */
  readonly text: string;
  /** How many rows it has, as drawn after that. */
  readonly count: string;
  /** Both, as it is announced. */
  readonly name: string;
  readonly open: boolean;
}

/** The words of a heading, out of what its group is called; `''` is a group of rows with nothing there. */
export function headingWords(ctx: ComponentContext): (label: string, heading: RowHeading) => HeadingText {
  const word = wordNow(ctx);
  return (label, { count, open }) => {
    const text = label === '' ? word('gesso.rowGroup.noValue') : label;
    return {
      text,
      count: word('gesso.rowGroup.count', { count }),
      name: word('gesso.rowGroup.name', { name: text, count }),
      open
    };
  };
}

/**
 * The inside of a heading: an arrow, the group and how many rows it has.
 *
 * The arrow points down over the rows and along the line without them, as
 * `Tree`'s does. All of it is one cell to a screen reader, whose name and
 * state are on the cell.
 */
export function groupHeading(
  heading: Observable<HeadingText>,
  color: Observable<UiColorValue>,
  muted: UiColorValue | Observable<UiColorValue> = 'textMuted'
): UiElement {
  return Row(
    { key: 'group', gap: 6, y: 'center', minWidth: 0, flexShrink: 1 },
    chevron(heading.pipe(map(({ open }) => (open ? CHEVRON_DOWN : CHEVRON_RIGHT))), color, 14),
    Text({
      text: heading.pipe(map(({ text }) => text)),
      color,
      textStyle: 'body',
      fontWeight: 600,
      maxLines: 1,
      textWrap: 'none',
      textOverflow: 'ellipsis',
      selectable: false,
      flexShrink: 1,
      minWidth: 0
    }),
    Text({
      text: heading.pipe(map(({ count }) => count)),
      color: muted,
      textStyle: 'bodySmall',
      maxLines: 1,
      textWrap: 'none',
      selectable: false,
      flexShrink: 0
    })
  );
}
