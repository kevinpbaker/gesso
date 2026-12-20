import { createComponent, renderRoot } from 'gesso-framework';
import { exampleRoot } from './ExampleRoot';
import { ActivityFeed } from './RecipeFeedExample';

/** The render worker behind `<LiveExample id="recipefeed" />`. */
renderRoot(exampleRoot(createComponent(ActivityFeed, {})));
