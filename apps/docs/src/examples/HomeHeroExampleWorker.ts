import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { HomeHero } from './HomeHeroExample';

/** The render worker behind `<LiveExample id="homehero" />`, the landing page's hero. */
renderRoot(exampleRoot(createComponent(HomeHero, {})));
