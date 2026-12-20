import { BehaviorSubject, Observable } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { createComponent } from 'gesso-framework';
import { renderTest } from 'gesso-testing';
import 'gesso-testing/matchers';

import {
  advance,
  colourOf,
  minuteColours,
  MINUTES_PER_DAY,
  openingBoard,
  UptimeGrid,
  type MinuteBoard
} from './UptimeGridExample';

/**
 * The cells-at-scale page's example: 1,440 squares, one per minute of
 * the day, each a cell of one `fanOut` registry over one board.
 */
describe('the docs uptime grid example', () => {
  it('shows the morning so far, with its incident', () => {
    const ui = renderTest(createComponent(UptimeGrid, {}), { width: 340, height: 280 });

    expect(ui.getByText('Payments API')).toBeDefined();
    const board = openingBoard();
    const failed = board.status.filter(status => status === 'failed').length;
    expect(failed).toBeGreaterThan(0);
    expect(ui.getByText(new RegExp(`${failed} failed$`))).toBeDefined();
  });

  it('holds one subscription on the board for every square', () => {
    const source = new BehaviorSubject(openingBoard());
    let subscriptions = 0;
    const board = new Observable<MinuteBoard>(subscriber => {
      subscriptions++;
      return source.subscribe(subscriber);
    });

    const minutes = minuteColours(board);
    for (let minute = 0; minute < MINUTES_PER_DAY; minute++) {
      minutes.for(minute).subscribe();
    }

    expect(minutes.size).toBe(MINUTES_PER_DAY);
    expect(subscriptions).toBe(1);
  });

  it('pushes only the two minutes a new reading touches', () => {
    const board = new BehaviorSubject(openingBoard());
    const minutes = minuteColours(board);
    let pushed = 0;
    for (let minute = 0; minute < MINUTES_PER_DAY; minute++) {
      minutes.for(minute).subscribe(() => pushed++);
    }
    pushed = 0;

    const before = board.value;
    board.next(advance(before, 'failed'));

    expect(pushed).toBe(2);
    expect(minutes.for(before.now).value).toBe(colourOf(board.value, before.now));
    expect(minutes.for(before.now).value).toBe('danger');
    expect(minutes.for(before.now + 1).value).toBe('primary');
  });
});
