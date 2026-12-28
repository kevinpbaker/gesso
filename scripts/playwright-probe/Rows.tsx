import { percent, type UiChild } from 'gesso-core';
import { Button, DataGrid, TextInput, type DataGridColumn } from 'gesso-components';
import { computed, internalState, rowSource, type RowPage, type RowQuery } from 'gesso-framework';

import { exampleRoot } from '../../apps/docs/src/examples/ExampleRoot.tsx';

export interface Piece {
  readonly id: number;
  readonly name: string;
  readonly count: number;
}

const TOTAL = 1_000_000;
const NAMES = ['Mug', 'Bowl', 'Plate', 'Planter'];
/** The page around this piece fails until it has been asked for twice. */
const BROKEN = 500_000;

const COLUMNS: readonly DataGridColumn[] = [
  { key: 'id', header: 'Piece', width: 110, align: 'end', sortable: true },
  { key: 'name', header: 'Name', width: 130 },
  { key: 'count', header: 'Count', width: 110, align: 'end', editable: true }
];

/**
 * A million rows on a server that takes a moment, made up as they are
 * asked for: the grid over a `rowSource` that no docs example is large
 * enough to be. A count over 99 is refused, and one page fails once, so
 * both ways of going wrong can be driven. Grouped, each name is a group of
 * 250,000.
 */
function Rows(): UiChild {
  const requests = internalState(0);
  const counts = new Map<number, number>();
  let broken = true;

  const load = async ({ start, limit, sort, filter, group }: RowQuery<string>): Promise<RowPage<Piece>> => {
    requests.value += 1;
    await pause(80);
    const kind = NAMES.findIndex(name => name.toLowerCase() === filter.toLowerCase());
    const each = TOTAL / NAMES.length;
    const total = filter === '' ? TOTAL : kind < 0 ? 0 : each;
    const rows = Array.from({ length: Math.max(0, Math.min(limit, total - start)) }, (_, index): Piece => {
      const place = sort?.direction === 'descending' ? total - 1 - start - index : start + index;
      const row =
        filter !== ''
          ? kind + place * NAMES.length
          : group === undefined
            ? place
            : Math.floor((start + index) / each) + ((start + index) % each) * NAMES.length;
      return { id: row + 1, name: NAMES[row % NAMES.length]!, count: counts.get(row + 1) ?? row % 60 };
    });
    if (broken && rows.some(row => row.id === BROKEN)) {
      broken = false;
      throw new Error('The stockroom did not answer.');
    }
    const names = filter === '' ? NAMES : NAMES.slice(kind, kind + 1);
    return group === undefined
      ? { rows, total }
      : { rows, total, groups: names.map(value => ({ value, count: each })) };
  };

  const pieces = rowSource<Piece, string>({ load, by: piece => piece.id, filter: '' });
  const active = internalState({ row: 0, column: 'id' });

  const status = computed(
    () =>
      pieces.error.value ??
      (pieces.loading.value || pieces.saving.value > 0
        ? 'Working'
        : `${pieces.rowCount.value} rows, ${requests.value} requests`)
  );

  return (
    <column width={percent(100)} height={percent(100)} gap={8} padding={8}>
      <row gap={8} y="end">
        <TextInput label="Find" width={120} onChange={text => pieces.filterBy(text)} />
        <Button label="Go to 500,000" onClick={() => (active.value = { row: BROKEN - 1, column: 'id' })} />
        <Button label="Retry" onClick={() => pieces.retry()} />
        <Button label="Group" onClick={() => pieces.groupBy('name')} />
      </row>
      <DataGrid
        label="Pieces"
        columns={COLUMNS}
        source={pieces}
        activeCell={active}
        onActiveCellChange={cell => (active.value = cell)}
        onCellChange={(row, _column, text) =>
          void pieces.edit(row, { count: Number(text) }, async piece => {
            await pause(200);
            if (piece.count > 99) {
              throw new Error('A shelf holds 99.');
            }
            counts.set(piece.id, piece.count);
          })
        }
        flexGrow={1}
        minHeight={0}
      />
      <text role="status" text={status} textStyle="bodySmall" />
    </column>
  );
}

const pause = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

export const rows = exampleRoot(<Rows />);
