import { interval, type Observable } from 'rxjs';

import { percent, type UiChild, type UiColorValue } from 'gesso-core';
import { computed, fanOut, internalState, type FanOut, type ComponentContext, type Inputs } from 'gesso-framework';

import { isStill } from '../still';
import { pickWeighted, seeded, type Random } from './sample';

/** How one minute of the payments API went. `waiting` is a minute that has not happened yet. */
export type MinuteStatus = 'ok' | 'slow' | 'failed' | 'waiting';

/** Today's board: one status for each minute of the day, and which minutes the last update changed. */
export interface MinuteBoard {
  readonly status: readonly MinuteStatus[];
  /** The minute in progress, counted from midnight. */
  readonly now: number;
  /** The minutes this board differs from the one before it in. */
  readonly touched: readonly number[];
}

export const MINUTES_PER_DAY = 24 * 60;

/** The day opens at noon, the instant every example's clock stands at. */
const NOON = 12 * 60;

const READINGS = [
  { value: 'ok' as const, weight: 975 },
  { value: 'slow' as const, weight: 20 },
  { value: 'failed' as const, weight: 5 }
];

function reading(random: Random): MinuteStatus {
  return pickWeighted(random, READINGS).value;
}

/** The morning so far, from one seed: mostly fine, with an incident from 09:41 to 09:52. */
export function openingBoard(): MinuteBoard {
  const random = seeded(0x9a7e);
  const status = Array.from({ length: MINUTES_PER_DAY }, (_, minute): MinuteStatus => {
    if (minute >= NOON) {
      return 'waiting';
    }
    if (minute >= 9 * 60 + 41 && minute <= 9 * 60 + 52) {
      return random() < 0.4 ? 'failed' : 'slow';
    }
    return reading(random);
  });
  return { status, now: NOON, touched: [] };
}

/** The next minute's reading arrives: two minutes change, the one that ended and the one that began. */
export function advance(board: MinuteBoard, next: MinuteStatus): MinuteBoard {
  if (board.now >= MINUTES_PER_DAY - 1) {
    return board;
  }
  const status = board.status.slice();
  status[board.now] = next;
  return { status, now: board.now + 1, touched: [board.now, board.now + 1] };
}

const COLOURS: Record<MinuteStatus, UiColorValue> = {
  ok: 'success',
  slow: 'warning',
  failed: 'danger',
  waiting: 'surfaceSunken'
};

/** What one minute's square is painted, read from the board. */
export function colourOf(board: MinuteBoard, minute: number): UiColorValue {
  return minute === board.now ? 'primary' : COLOURS[board.status[minute]];
}

function summary(board: MinuteBoard): string {
  const count = (wanted: MinuteStatus): number => board.status.filter(status => status === wanted).length;
  return `${count('ok')} OK, ${count('slow')} slow, ${count('failed')} failed`;
}

const BLOCKS = [
  { label: '00:00', firstHour: 0 },
  { label: '06:00', firstHour: 6 },
  { label: '12:00', firstHour: 12 },
  { label: '18:00', firstHour: 18 }
];

// #region registry
/**
 * One registry for all 1,440 squares. It follows the board once, and
 * `changed` tells it which minutes a new board touched, so an update
 * reads those squares rather than every one.
 */
export function minuteColours(board: Observable<MinuteBoard>): FanOut<MinuteBoard, UiColorValue> {
  return fanOut(board, (snapshot: MinuteBoard, minute) => colourOf(snapshot, minute as number), {
    initial: COLOURS.waiting,
    changed: next => next.touched,
    label: 'payments.minutes'
  });
}
// #endregion registry

/** The payments API, minute by minute: each square reads its own minute of today's board. */
export function UptimeGrid(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const board = internalState(openingBoard());
  // #region square
  const minutes = minuteColours(board);
  ctx.onUnmount(() => minutes.close());

  const square = (minute: number): UiChild => (
    <box key={minute} flexGrow={1} minWidth={0} height={6} borderRadius={1} backgroundColor={minutes.for(minute)} />
  );
  // #endregion square

  const totals = computed(() => summary(board.value));

  ctx.onMount(() => {
    if (isStill()) {
      return;
    }
    const random = seeded(0x51de);
    ctx.effect(interval(600), () => {
      board.value = advance(board.value, reading(random));
    });
  });

  return (
    <column gap={12} padding={16} width={percent(100)} height={percent(100)} backgroundColor="background">
      <row y="center" x="space-between" gap={8}>
        <text text="Payments API" textStyle="title" />
        <text text="Today, by minute" textStyle="bodySmall" color="textMuted" />
      </row>
      <column gap={6}>
        {BLOCKS.map(block => (
          <row key={block.label} gap={8}>
            <text text={block.label} textStyle="bodySmall" color="textMuted" width={40} />
            <column gap={1} flexGrow={1} minWidth={0}>
              {Array.from({ length: 6 }, (_, offset) => {
                const hour = block.firstHour + offset;
                return (
                  <row key={hour} gap={1}>
                    {Array.from({ length: 60 }, (_, minute) => square(hour * 60 + minute))}
                  </row>
                );
              })}
            </column>
          </row>
        ))}
      </column>
      <row gap={12} rowGap={6} y="center" flexWrap="wrap">
        <Legend colour={COLOURS.ok} label="OK" />
        <Legend colour={COLOURS.slow} label="Slow" />
        <Legend colour={COLOURS.failed} label="Failed" />
        <text text={totals} textStyle="bodySmall" color="textMuted" />
      </row>
    </column>
  );
}

function Legend(inputs: Inputs<{ colour: UiColorValue; label: string }>): UiChild {
  return (
    <row gap={4} y="center">
      <box width={8} height={8} borderRadius={2} backgroundColor={inputs.colour} />
      <text text={inputs.label} textStyle="bodySmall" />
    </row>
  );
}
