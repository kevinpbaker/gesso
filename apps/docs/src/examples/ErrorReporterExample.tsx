import { percent, type UiChild } from 'gesso-core';
import { Button } from 'gesso-components';
import type { RuntimeErrorSource } from 'gesso-framework';

/** One failure as the shop's error service receives it. */
export interface ErrorReport {
  readonly message: string;
  readonly stack: string | undefined;
  readonly source: RuntimeErrorSource;
  readonly release: string;
  /** Whether it should wake somebody: nothing is painting, or a worker may not have started. */
  readonly urgent: boolean;
}

// #region reporter
/**
 * The `onError` of a shipped app: each distinct failure is sent once,
 * with the release it happened in, and marked urgent when the source
 * says the screen may no longer be true.
 *
 * An error thrown every frame arrives every frame, so the reporter
 * keeps what it has sent and counts the repeats instead of sending
 * them. It never throws: it runs in the shell's message handler, and a
 * throw there is a second error that nothing reports.
 */
export function createErrorReporter(send: (report: ErrorReport) => void, release: string) {
  const repeats = new Map<string, number>();
  return (message: string, stack: string | undefined, source: RuntimeErrorSource): void => {
    const key = `${source}\n${message}\n${stack ?? ''}`;
    const seen = repeats.get(key);
    repeats.set(key, (seen ?? 0) + 1);
    if (seen !== undefined) {
      return;
    }
    try {
      send({ message, stack, source, release, urgent: source === 'renderer' || source === 'uncaught' });
    } catch {
      // The error service is down too. Nothing here can do better than drop it.
    }
  };
}
// #endregion reporter

/** A packing desk whose label printer is not connected, so printing throws. */
export function PrintSlip(): UiChild {
  return (
    <column padding={16} width={percent(100)}>
      <Button
        label="Print slip"
        onClick={() => {
          throw new Error('No label printer is connected.');
        }}
      />
    </column>
  );
}
