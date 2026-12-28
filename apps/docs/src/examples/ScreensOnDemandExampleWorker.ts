import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { STUDIO_ROUTES, StudioScreens } from './ScreensOnDemandExample';

/** The render worker behind `<LiveExample id="screensondemand" />`. */
renderRoot(exampleRoot(createComponent(StudioScreens, {}))).useRoutes(STUDIO_ROUTES);
