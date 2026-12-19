import { afterEach, describe, expect, it, vi } from 'vitest';

import type { UiSemanticsRecord } from 'gesso-core';
import { createComponent } from 'gesso-framework';
import { renderTest, type Rendered } from 'gesso-testing';
import 'gesso-testing/matchers';

import { HomeHero, SEEDED_REQUESTS, seedRequests } from './HomeHeroExample';

const SIZE = { width: 520, height: 340 };

function hero(): Rendered {
  return renderTest(createComponent(HomeHero, {}), SIZE);
}

function rows(ui: Rendered): UiSemanticsRecord[] {
  return ui
    .getAllByRole('row')
    .slice(1)
    .map(row => ui.getSemantics(row));
}

/** The latency column of the mounted body rows, top to bottom, in milliseconds. */
function latencies(ui: Rendered): number[] {
  return ui
    .getAllByRole('row')
    .slice(1)
    .map(row => Number.parseInt(ui.textOf(row).at(-1) ?? '', 10));
}

/**
 * The landing page's hero: three live metrics over a request log of
 * four thousand rows that sorts, takes a choice, and holds itself while
 * a row is chosen so the row stays put.
 */
describe('the home page hero example', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens on the metrics and a log of four thousand requests, newest first', () => {
    const ui = hero();

    for (const label of ['Requests / s', 'p95 latency', 'Error rate']) {
      expect(ui.textOf()).toContain(label);
    }
    expect(ui.getByRole('grid')).toHaveSemantics({ role: 'grid', name: 'Requests' });
    expect(ui.getAllByRole('columnheader').map(header => ui.getSemantics(header).label)).toEqual([
      'Time',
      'Request',
      'Status',
      'Latency'
    ]);

    const first = rows(ui)[0];
    expect(first.setSize).toBe(SEEDED_REQUESTS);
    // Sorted by time, descending: the first row on screen is the last one logged.
    const seeded = seedRequests(SEEDED_REQUESTS, Date.now());
    const newest = seeded[seeded.length - 1];
    expect(ui.textOf(ui.getAllByRole('row')[1])).toContain(newest.path);
  });

  it('sorts the whole log by latency from the header', () => {
    const ui = hero();
    const latency = ui.getByRole('columnheader', { name: 'Latency' });
    const all = seedRequests(SEEDED_REQUESTS, Date.now()).map(request => request.latencyMs);

    ui.fireEvent.click(latency);
    ui.frame();
    expect(latencies(ui)[0]).toBe(Math.min(...all));

    ui.fireEvent.click(latency);
    ui.frame();
    expect(latencies(ui)[0]).toBe(Math.max(...all));
    expect(ui.getSemantics(latency).description).toBe('sorted descending');
  });

  it('holds the log while a row is chosen, and Resume lets the waiting requests in', () => {
    vi.useFakeTimers();
    const ui = hero();
    ui.frame();
    expect(ui.queryByRole('button', { name: 'Resume' })).toBeNull();

    ui.fireEvent.click(ui.getAllByRole('row')[3]);
    ui.frame();
    const chosen = () => rows(ui).filter(record => record.states?.includes('selected'));
    expect(chosen()).toHaveLength(1);
    expect(chosen()[0].posInSet).toBe(3);

    // Ten seconds of traffic arrive while the row is chosen, and none of it enters the log.
    vi.advanceTimersByTime(10_000);
    ui.frame();
    expect(rows(ui)[0].setSize).toBe(SEEDED_REQUESTS);
    expect(chosen()[0].posInSet).toBe(3);
    const waiting = ui.textOf().find(text => text.endsWith(' new'));
    expect(waiting).toBeDefined();
    const count = Number.parseInt(waiting ?? '', 10);
    expect(count).toBeGreaterThan(0);

    ui.fireEvent.click(ui.getByRole('button', { name: 'Resume' }));
    ui.frame();
    expect(rows(ui)[0].setSize).toBe(SEEDED_REQUESTS + count);
    expect(chosen()).toHaveLength(0);
    expect(ui.queryByRole('button', { name: 'Resume' })).toBeNull();
  });
});
