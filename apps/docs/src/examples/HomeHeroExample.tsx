import { interval } from 'rxjs';

import { fr, minmax, percent, type PaintBox, type PaintSurface, type UiChild, type UiColorValue } from 'gesso-core';
import { Button, DataTable, type DataColumn, type DataTableSort } from 'gesso-components';
import { computed, Each, internalState, Show, type ComponentContext, type Inputs } from 'gesso-framework';

import { isStill, stillNow } from '../still';

/** One request in the log. */
export interface ApiRequest {
  readonly id: number;
  /** When it finished, in epoch milliseconds. */
  readonly at: number;
  readonly method: 'GET' | 'POST' | 'DELETE';
  readonly path: string;
  readonly status: number;
  readonly latencyMs: number;
}

/** How many requests the log opens with. */
export const SEEDED_REQUESTS = 4000;

/** A frame's worth of time, on the worker's own clock. */
const FRAME_MS = 16;
/** How often a sparkline takes a new reading. */
const STEP_MS = 400;
/** How often the log takes new requests. */
const ARRIVAL_MS = 350;
/** Readings a sparkline holds. */
const POINTS = 40;

/**
 * A small seeded generator, so the log reads the same on every load
 * and a spec can name what is in it.
 */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ENDPOINTS: readonly { method: ApiRequest['method']; path: () => string; base: number; weight: number }[] = [
  { method: 'GET', path: () => `/customers/cus_${token(6)}`, base: 38, weight: 18 },
  { method: 'POST', path: () => '/payment_intents', base: 120, weight: 14 },
  { method: 'POST', path: () => `/payment_intents/pi_${token(6)}/confirm`, base: 210, weight: 10 },
  { method: 'GET', path: () => '/balance', base: 22, weight: 9 },
  { method: 'GET', path: () => `/invoices?customer=cus_${token(6)}`, base: 64, weight: 9 },
  { method: 'POST', path: () => '/refunds', base: 160, weight: 5 },
  { method: 'GET', path: () => `/subscriptions/sub_${token(6)}`, base: 44, weight: 8 },
  { method: 'POST', path: () => '/checkout/sessions', base: 140, weight: 7 },
  { method: 'DELETE', path: () => `/customers/cus_${token(6)}/sources/card_${token(4)}`, base: 70, weight: 3 },
  { method: 'GET', path: () => '/events?limit=100', base: 90, weight: 6 },
  { method: 'POST', path: () => '/webhook_endpoints/retry', base: 300, weight: 2 }
];

const STATUSES: readonly { code: number; weight: number }[] = [
  { code: 200, weight: 780 },
  { code: 201, weight: 90 },
  { code: 204, weight: 20 },
  { code: 304, weight: 30 },
  { code: 400, weight: 22 },
  { code: 401, weight: 12 },
  { code: 404, weight: 24 },
  { code: 409, weight: 6 },
  { code: 429, weight: 10 },
  { code: 500, weight: 3 },
  { code: 502, weight: 2 },
  { code: 503, weight: 1 }
];

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
let random = seeded(0x6e550);

function token(length: number): string {
  let out = '';
  for (let at = 0; at < length; at++) {
    out += ALPHABET[Math.floor(random() * ALPHABET.length)];
  }
  return out;
}

function pick<T extends { weight: number }>(choices: readonly T[]): T {
  const total = choices.reduce((sum, choice) => sum + choice.weight, 0);
  let roll = random() * total;
  for (const choice of choices) {
    roll -= choice.weight;
    if (roll < 0) {
      return choice;
    }
  }
  return choices[choices.length - 1];
}

function nextRequest(id: number, at: number): ApiRequest {
  const endpoint = pick(ENDPOINTS);
  const status = pick(STATUSES).code;
  // A long tail, as real latency has: most requests near the base, a few far past it.
  const tail = -Math.log(1 - random() * 0.995);
  const slow = status >= 500 ? 4 : status === 304 ? 0.4 : 1;
  return {
    id,
    at,
    method: endpoint.method,
    path: endpoint.path(),
    status,
    latencyMs: Math.max(3, Math.round(endpoint.base * slow * (0.55 + tail * 0.6)))
  };
}

/** The log's first page: `count` requests over the quarter hour before `now`. */
export function seedRequests(count: number, now: number): ApiRequest[] {
  random = seeded(0x6e550);
  const span = 15 * 60 * 1000;
  return Array.from({ length: count }, (_, id) => nextRequest(id, now - span + Math.round((id / count) * span)));
}

function clockOf(ms: number, tenths: boolean): string {
  const time = new Date(ms);
  const two = (value: number) => String(value).padStart(2, '0');
  const seconds = `${two(time.getHours())}:${two(time.getMinutes())}:${two(time.getSeconds())}`;
  return tenths ? `${seconds}.${Math.floor(time.getMilliseconds() / 100)}` : seconds;
}

function statusTone(status: number): UiColorValue {
  return status >= 500 ? 'danger' : status >= 400 ? 'warning' : 'success';
}

const COLUMNS: readonly DataColumn<ApiRequest>[] = [
  {
    key: 'time',
    header: 'Time',
    width: 60,
    compare: (a, b) => a.at - b.at,
    cell: (request, _index, color) => <text text={clockOf(request.at, false)} textStyle="bodySmall" color={color} />
  },
  {
    key: 'request',
    header: 'Request',
    // `minmax(0, …)` lets the track narrow below its longest path, which then ends in an ellipsis.
    width: minmax(0, fr(1)),
    compare: (a, b) => a.path.localeCompare(b.path),
    cell: (request, _index, color) => (
      <row gap={5} y="center" width={percent(100)}>
        <text text={request.method} textStyle="label" color="textMuted" flexShrink={0} />
        <text
          text={request.path}
          textStyle="bodySmall"
          color={color}
          flexGrow={1}
          flexShrink={1}
          minWidth={0}
          maxLines={1}
          textOverflow="ellipsis"
        />
      </row>
    )
  },
  {
    key: 'status',
    header: 'Status',
    width: 70,
    compare: (a, b) => a.status - b.status,
    cell: (request, _index, color) => (
      <row gap={5} y="center">
        <box width={6} height={6} borderRadius={3} backgroundColor={statusTone(request.status)} />
        <text text={String(request.status)} textStyle="bodySmall" color={color} />
      </row>
    )
  },
  {
    key: 'latency',
    header: 'Latency',
    width: 76,
    align: 'end',
    compare: (a, b) => a.latencyMs - b.latencyMs,
    cell: (request, _index, color) => <text text={`${request.latencyMs} ms`} textStyle="bodySmall" color={color} />
  }
];

const RequestTable = DataTable<ApiRequest>;

/** A reading that wanders around `mean` and is pulled back to it, with the odd spike. */
function walk(previous: number, mean: number, spread: number, spike: number): number {
  const pulled = previous + (mean - previous) * 0.18 + (random() - 0.5) * spread;
  return random() < 0.025 ? pulled + spike * (0.6 + random() * 0.4) : Math.max(0, pulled);
}

interface Metric {
  readonly key: string;
  readonly label: string;
  readonly mean: number;
  readonly spread: number;
  readonly spike: number;
  readonly format: (value: number) => string;
  readonly ink: UiColorValue;
}

const METRICS: readonly Metric[] = [
  {
    key: 'rps',
    label: 'Requests / s',
    mean: 1240,
    spread: 90,
    spike: 420,
    format: value => Math.round(value).toLocaleString('en-US'),
    ink: 'primary'
  },
  {
    key: 'p95',
    label: 'p95 latency',
    mean: 182,
    spread: 14,
    spike: 140,
    format: value => `${Math.round(value)} ms`,
    ink: 'secondary'
  },
  {
    key: 'errors',
    label: 'Error rate',
    mean: 0.42,
    spread: 0.06,
    spike: 0.9,
    format: value => `${value.toFixed(2)}%`,
    ink: 'danger'
  }
];

/**
 * A sparkline that slides left continuously rather than stepping.
 *
 * Readings arrive every `STEP_MS`; `phase` is how far the clock has
 * got towards the next one, so the line moves a little every frame.
 */
function drawSparkline(
  surface: PaintSurface,
  width: number,
  height: number,
  readings: readonly number[],
  phase: number,
  ink: UiColorValue
): void {
  const low = Math.min(...readings);
  const high = Math.max(...readings);
  const span = high - low || 1;
  const step = width / (POINTS - 2);
  const xOf = (at: number) => (at - phase) * step;
  const yOf = (value: number) => 2 + (1 - (value - low) / span) * (height - 4);
  surface.beginPath();
  readings.forEach((value, at) =>
    at === 0 ? surface.moveTo(xOf(at), yOf(value)) : surface.lineTo(xOf(at), yOf(value))
  );
  surface.lineTo(xOf(readings.length - 1), height);
  surface.lineTo(xOf(0), height);
  surface.closePath();
  surface.save();
  surface.alpha(0.16);
  surface.fillColor(ink);
  surface.fill();
  surface.restore();
  surface.beginPath();
  readings.forEach((value, at) =>
    at === 0 ? surface.moveTo(xOf(at), yOf(value)) : surface.lineTo(xOf(at), yOf(value))
  );
  surface.strokeColor(ink);
  surface.lineWidth(1.5);
  surface.lineJoin('round');
  surface.stroke();
}

// #region homehero
/**
 * A payments API's live operations view: three metrics that tick, and
 * the request log behind them, four thousand rows and growing.
 *
 * Choosing a request holds the log, as a live tail does, so the row
 * stays where it was chosen; what arrives meanwhile waits, counted,
 * until Resume.
 *
 * Everything that moves here runs on the render worker's own timers,
 * so it keeps moving while the page's main thread is busy.
 */
export function HomeHero(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const started = stillNow();
  const requests = internalState<readonly ApiRequest[]>(seedRequests(SEEDED_REQUESTS, started));
  const sort = internalState<DataTableSort | null>({ column: 'time', direction: 'descending' });
  const chosen = internalState(-1);
  const waiting = internalState<readonly ApiRequest[]>([]);
  const held = computed(() => chosen.value >= 0);
  const waitingCount = computed(() => `${waiting.value.length} new`);
  const now = internalState(started);
  const phase = internalState(0);
  const readings = internalState<Record<string, readonly number[]>>(
    Object.fromEntries(
      METRICS.map(metric => {
        let value = metric.mean;
        return [metric.key, Array.from({ length: POINTS }, () => (value = walk(value, metric.mean, metric.spread, 0)))];
      })
    )
  );

  const clock = computed(() => clockOf(now.value, true));
  // The live dot breathes once a second, and stops while the log is held.
  const breath = computed(() => (held.value ? 1 : 0.45 + 0.55 * Math.abs(Math.cos((now.value / 1000) * Math.PI))));
  const dot = computed<UiColorValue>(() => (held.value ? 'borderStrong' : 'success'));

  ctx.onMount(() => {
    if (isStill()) {
      return;
    }
    let lastStep = performance.now();
    ctx.effect(interval(FRAME_MS), () => {
      const at = performance.now();
      now.value = Date.now();
      if (at - lastStep >= STEP_MS) {
        lastStep = at;
        const next: Record<string, readonly number[]> = {};
        for (const metric of METRICS) {
          const series = readings.value[metric.key];
          next[metric.key] = [
            ...series.slice(1),
            walk(series[series.length - 1], metric.mean, metric.spread, metric.spike)
          ];
        }
        readings.value = next;
      }
      phase.value = Math.min(1, (at - lastStep) / STEP_MS);
    });
    ctx.effect(interval(ARRIVAL_MS), () => {
      const arriving = random() < 0.35 ? 0 : random() < 0.7 ? 1 : 2;
      if (arriving === 0) {
        return;
      }
      const first = requests.value.length + waiting.value.length;
      const fresh = Array.from({ length: arriving }, (_, offset) =>
        nextRequest(first + offset, Date.now() - offset * 40)
      );
      if (held.value) {
        waiting.value = [...waiting.value, ...fresh];
      } else {
        requests.value = [...requests.value, ...fresh];
      }
    });
  });

  const resume = (): void => {
    requests.value = [...requests.value, ...waiting.value];
    waiting.value = [];
    chosen.value = -1;
  };

  return (
    <column width={percent(100)} height={percent(100)} padding={12} gap={10} backgroundColor="background">
      <row gap={6} y="center" height={28}>
        <box width={8} height={8} borderRadius={4} backgroundColor={dot} opacity={breath} />
        <text text="payments-api" textStyle="body" fontWeight={600} maxLines={1} flexShrink={0} />
        <Show
          when={held}
          otherwise={() => <text text="production" textStyle="bodySmall" color="textMuted" maxLines={1} />}>
          {() => (
            <row gap={6} y="center">
              <text text={waitingCount} textStyle="bodySmall" color="textMuted" maxLines={1} />
              <Button label="Resume" size="small" variant="tonal" tone="accent" onClick={resume} />
            </row>
          )}
        </Show>
        <box flexGrow={1} />
        <text text={clock} textStyle="bodySmall" color="textMuted" maxLines={1} flexShrink={0} />
      </row>

      <row gap={8}>
        <Each of={METRICS} by="key">
          {metric => (
            <column
              flexGrow={1}
              flexBasis={0}
              gap={2}
              padding={8}
              borderRadius={8}
              borderWidth={1}
              borderColor="borderSubtle"
              backgroundColor="surface">
              <text text={metric.label} textStyle="label" color="textMuted" maxLines={1} />
              <text
                text={computed(() => {
                  const series = readings.value[metric.key];
                  return metric.format(series[series.length - 1]);
                })}
                textStyle="title"
              />
              <paint
                width={percent(100)}
                height={22}
                paint={computed(() => {
                  const series = readings.value[metric.key];
                  const at = phase.value;
                  return {
                    inputs: [series, at],
                    draw: (surface: PaintSurface, box: PaintBox) =>
                      drawSparkline(surface, box.width, box.height, series, at, metric.ink)
                  };
                })}
              />
            </column>
          )}
        </Each>
      </row>

      <RequestTable
        label="Requests"
        columns={COLUMNS}
        rows={requests}
        rowHeight={26}
        columnGap={6}
        flexGrow={1}
        sort={sort}
        onSortChange={next => (sort.value = next)}
        selectedRow={chosen}
        onSelect={index => (chosen.value = index)}
      />
    </column>
  );
}
// #endregion homehero
