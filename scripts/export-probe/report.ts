import { Column, Row, Text, type UiChild } from '../../packages/core/src/index.ts';

/** How many rows, notes and pages the report below comes to; the script counts them again in the files. */
export const REPORT = { rows: 55, notes: 6 } as const;

/** A document some pages long: rows, boxes that should not be cut, and a paragraph that has to be. */
export function report(): UiChild {
  const row = (i: number): UiChild =>
    Row(
      { paddingY: 6, paddingX: 10, gap: 12, y: 'center', backgroundColor: i % 2 === 0 ? '#ffffff' : '#f2f2f2' },
      Text({ text: `#${4800 + i}`, width: 60, fontSize: 12 }),
      Text({ text: ['Speckled mug', 'Fog bowl', 'Moss planter'][i % 3]!, flexGrow: 1, fontSize: 12 }),
      Text({ text: `$${(12 + i * 7.5).toFixed(2)}`, fontSize: 12 })
    );
  const words = 'The studio fires twice a week, and each piece is glazed by hand. ';
  return Column(
    { gap: 14 },
    Text({ text: 'Orders in December', fontSize: 28, fontWeight: 700 }),
    Column({}, ...Array.from({ length: REPORT.rows }, (_, i) => row(i))),
    ...Array.from({ length: REPORT.notes }, (_, i) =>
      Column(
        { gap: 6, padding: 14, borderWidth: 1, borderColor: '#223270', borderRadius: 10 },
        Text({ text: `Note ${i + 1}`, fontSize: 15, fontWeight: 700 }),
        Text({ text: words.repeat(6), fontSize: 12 })
      )
    ),
    Text({ text: words.repeat(60), fontSize: 13 })
  );
}

export function footer(page: { readonly number: number; readonly count: number }): UiChild {
  return Row(
    { paddingTop: 12, x: 'right' },
    Text({ text: `Page ${page.number} of ${page.count}`, fontSize: 10, color: '#666666' })
  );
}
