import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { IslandMotion } from './IslandMotionExample';

/** The render worker behind `<LiveExample id="islandmotion" />`. */
renderRoot(exampleRoot(createComponent(IslandMotion, {})));
