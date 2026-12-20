import { fr, minmax, percent, type UiChild } from 'gesso-core';
import { DataTable, type DataColumn } from 'gesso-components';
import { computed, internalState, Show } from 'gesso-framework';

import { integerBetween, pick, pickWeighted, seeded } from './sample';

// #region data
/** One request to Juniper's payments API, as its request log keeps it. */
export interface ApiRequest {
  readonly id: number;
  readonly route: string;
  readonly status: number;
  readonly ms: number;
}

const ROUTES = ['POST /payments', 'GET /payments/:id', 'POST /refunds', 'GET /orders', 'POST /webhooks'];
const STATUSES = [
  { status: 200, weight: 70 },
  { status: 201, weight: 15 },
  { status: 402, weight: 6 },
  { status: 404, weight: 5 },
  { status: 500, weight: 4 }
];

/**
 * The log, built once, at module scope, from a seeded generator: the
 * same 100,000 requests on every load, so the spec can name the row a
 * sort puts first.
 */
export const REQUESTS: readonly ApiRequest[] = (() => {
  const random = seeded(0x10c);
  return Array.from({ length: 100000 }, (_, index) => ({
    id: index + 1,
    route: pick(random, ROUTES),
    status: pickWeighted(random, STATUSES).status,
    ms: integerBetween(random, 4, 999)
  }));
})();
// #endregion data

// #region columns
/**
 * The columns, declared once: they are the table's track list. Every
 * column has a `compare`, so every header sorts, and every cell binds
 * the `color` it is handed, so it stays readable on the chosen row.
 */
const COLUMNS: readonly DataColumn<ApiRequest>[] = [
  {
    key: 'id',
    header: '#',
    width: 64,
    align: 'end',
    compare: (a, b) => a.id - b.id,
    cell: (request, _index, color) => (
      <text text={request.id.toLocaleString('en-US')} textStyle="bodySmall" color={color} />
    )
  },
  {
    key: 'route',
    header: 'Route',
    width: minmax(0, fr(1)),
    compare: (a, b) => (a.route < b.route ? -1 : a.route > b.route ? 1 : 0),
    cell: (request, _index, color) => (
      <text text={request.route} textStyle="bodySmall" color={color} maxLines={1} textOverflow="ellipsis" />
    )
  },
  {
    key: 'status',
    header: 'Status',
    width: 52,
    align: 'end',
    compare: (a, b) => a.status - b.status,
    cell: (request, _index, color) => <text text={String(request.status)} textStyle="bodySmall" color={color} />
  },
  {
    key: 'ms',
    header: 'Time',
    width: 64,
    align: 'end',
    compare: (a, b) => a.ms - b.ms,
    cell: (request, _index, color) => <text text={`${request.ms} ms`} textStyle="bodySmall" color={color} />
  }
];
// #endregion columns

// #region table
/** Named once, because a JSX tag cannot carry a type argument. */
const RequestTable = DataTable<ApiRequest>;

/**
 * The payments API's request log. The table owns the sort; the screen
 * owns the chosen row, an index into `rows`, so the detail line and the
 * highlight are the same number and survive a sort.
 */
export function RequestLog(): UiChild {
  const chosen = internalState(-1);

  return (
    <column gap={10} padding={16} width={percent(100)} height={percent(100)}>
      <text text="Payments API: 100,000 requests" textStyle="label" color="textMuted" />
      <RequestTable
        label="Requests"
        columns={COLUMNS}
        rows={REQUESTS}
        rowHeight={28}
        columnGap={8}
        height={240}
        selectedRow={chosen}
        onSelect={index => (chosen.value = index)}
      />
      <Show when={computed(() => chosen.value >= 0)}>
        {() => (
          <text
            text={computed(() => {
              const request = REQUESTS[chosen.value];
              return `Request ${request.id.toLocaleString('en-US')}: ${request.route}, ${request.status} in ${request.ms} ms`;
            })}
            textStyle="bodySmall"
          />
        )}
      </Show>
    </column>
  );
}
// #endregion table
