import { percent, type UiChild } from 'gesso-core';
import { Button, Spinner } from 'gesso-components';
import { route, RouterOutlet, RouterService, type ComponentContext, type Inputs } from 'gesso-framework';

import { juniper } from './sample';

// #region routes
/** The start screen is part of what the worker loads first. */
export const Today = route({ path: '/', component: TodayScreen });

/** Few people open the stocktake, so its file is fetched when someone does. */
export const Stocktake = route({
  path: '/stocktake',
  load: () => import('./screens/StocktakeScreen'),
  pending: () => <Spinner label="Opening the stocktake" />,
  failed: ({ retry }) => <ScreenProblem onRetry={retry} />
});
// #endregion routes

export const STUDIO_ROUTES = { routes: [Today, Stocktake], notFound: Today };

/** The app: a bar to move between the two screens, and the outlet. */
export function StudioScreens(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const router = ctx.inject(RouterService);
  return (
    <column width={percent(100)} height={percent(100)} backgroundColor="background">
      <row gap={4} padding={8} backgroundColor="surface">
        <Button label="Today" variant="plain" onClick={() => router.go(Today)} />
        <Button label="Stocktake" variant="plain" onClick={() => router.go(Stocktake)} />
      </row>
      <box flexGrow={1} padding={16} x="stretch">
        <RouterOutlet />
      </box>
    </column>
  );
}

function TodayScreen(): UiChild {
  const toPack = juniper.orders.filter(order => order.status === 'Paid').length;
  return (
    <column gap={8}>
      <text text="Good morning, Marisol" textStyle="title" />
      <text text={`${toPack} paid orders are waiting to be packed.`} color="textMuted" />
    </column>
  );
}

/** What stands in for a screen that did not load. */
function ScreenProblem(inputs: Inputs<{ onRetry: () => void }>): UiChild {
  return (
    <column gap={8} x="start">
      <text text="This screen didn't load." color="danger" />
      <Button label="Try again" variant="outlined" onClick={() => inputs.onRetry.value()} />
    </column>
  );
}
