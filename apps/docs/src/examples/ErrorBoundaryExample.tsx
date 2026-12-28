import type { Observable } from 'rxjs';

import type { UiChild } from 'gesso-core';
import { Button } from 'gesso-components';
import { ErrorBoundary, type Inputs } from 'gesso-framework';

/** What the dashboard reads: today's takings, and how many orders wait to ship. */
export interface StudioFeeds {
  readonly takings: Observable<string>;
  /** Subscribing connects to the shipping queue, so subscribing again connects again. */
  readonly waiting: Observable<string>;
}

// #region dashboard
/**
 * Two tiles, each on its own service. Shipping has a boundary, so when
 * its queue drops the connection the tile says so and offers another
 * try, and the takings beside it go on.
 */
export function StudioDashboard(inputs: Inputs<{ feeds: StudioFeeds }>): UiChild {
  const { takings, waiting } = inputs.feeds.value;
  return (
    <row gap={12} padding={16}>
      <Tile title="Takings today" value={takings} />
      <ErrorBoundary fallback={({ retry }) => <TileProblem title="Waiting to ship" onRetry={retry} />}>
        <Tile title="Waiting to ship" value={waiting} />
      </ErrorBoundary>
    </row>
  );
}

function TileProblem(inputs: Inputs<{ title: string; onRetry: () => void }>): UiChild {
  return (
    <column gap={6} padding={16} borderRadius={10} backgroundColor="surface">
      <text text={inputs.title} textStyle="label" color="textMuted" />
      <text text="We can't reach this service." textStyle="bodySmall" color="danger" />
      <Button label="Try again" variant="outlined" onClick={() => inputs.onRetry.value()} />
    </column>
  );
}
// #endregion dashboard

function Tile(inputs: Inputs<{ title: string; value: string }>): UiChild {
  return (
    <column gap={6} padding={16} borderRadius={10} backgroundColor="surface">
      <text text={inputs.title} textStyle="label" color="textMuted" />
      <text text={inputs.value} textStyle="headline" />
    </column>
  );
}
