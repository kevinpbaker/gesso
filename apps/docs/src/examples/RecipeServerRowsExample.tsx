import { percent, type UiChild } from 'gesso-core';
import { Button, DataGrid, TextInput, type DataGridColumn } from 'gesso-components';
import {
  computed,
  debounced,
  defineChannel,
  internalState,
  rowSource,
  type ComponentContext,
  type Inputs,
  type RowPage,
  type RowQuery
} from 'gesso-framework';

// #region contract
export interface Piece {
  readonly id: number;
  readonly product: string;
  readonly shelf: string;
  readonly count: number;
}

export interface StockroomView {
  /** How many counts have been saved. */
  readonly saves: number;
}

export interface StockroomCommands {
  /** One range of pieces, in the order and through the filter asked for. */
  page(query: RowQuery<string>): Promise<RowPage<Piece>>;
  /** Saves a count and answers with the piece. Fails when a shelf cannot hold that many. */
  recount(id: number, count: number): Promise<Piece>;
}

export const Stockroom = defineChannel('docs-stockroom', {
  view: { saves: 0 } as StockroomView,
  commands: {} as StockroomCommands
});
// #endregion contract

// #region columns
const COLUMNS: readonly DataGridColumn[] = [
  { key: 'id', header: 'Piece', width: 76, align: 'end', sortable: true },
  { key: 'product', header: 'Product', width: 140, sortable: true },
  { key: 'shelf', header: 'Shelf', width: 64, sortable: true },
  { key: 'count', header: 'Count', width: 72, align: 'end', sortable: true, editable: true }
];
// #endregion columns

// #region screen
/** Every piece in the stockroom, loaded as it is scrolled to. */
export function StockroomScreen(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const stockroom = ctx.channel(Stockroom);
  const pieces = rowSource({
    load: (query: RowQuery<string>) => stockroom.request.page(query),
    by: piece => piece.id,
    filter: ''
  });

  const find = internalState('');
  ctx.effect(debounced(find, 200), text => pieces.filterBy(text));

  const recount = (row: number, text: string): void => {
    const count = Number(text);
    if (text.trim() === '' || !Number.isInteger(count) || count < 0) {
      pieces.report(`"${text}" is not a count.`);
      return;
    }
    void pieces.edit(row, { count }, piece => stockroom.request.recount(piece.id, count));
  };

  const status = computed(() => {
    if (pieces.error.value !== null) {
      return pieces.error.value;
    }
    return pieces.loading.value ? 'Loading…' : `${pieces.rowCount.value.toLocaleString('en-US')} pieces`;
  });

  return (
    <column gap={10} padding={16} width={percent(100)} height={percent(100)}>
      <TextInput label="Find a product" value={find} onChange={text => (find.value = text)} />
      <DataGrid
        label="Stockroom"
        columns={COLUMNS}
        source={pieces}
        onCellChange={(row, _column, text) => recount(row, text)}
        flexGrow={1}
        minHeight={0}
      />
      <row gap={10} x="space-between" y="center">
        <text
          text={status}
          role="status"
          textStyle="bodySmall"
          color={computed(() => (pieces.error.value === null ? 'textMuted' : 'danger'))}
          flexShrink={1}
        />
        <Button label="Reload" size="small" variant="outlined" onClick={() => pieces.reload()} />
      </row>
    </column>
  );
}
// #endregion screen
