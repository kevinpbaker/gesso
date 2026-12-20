import { createComponent, renderRoot } from 'gesso-framework';

import { exampleRoot } from './ExampleRoot';
import { sessionSource, Session } from './RecipeSignInAuth';
import { OrdersToPack, PackingQueue, packingSource, rememberedClient, studioServer } from './RecipeSignInTokensExample';

/**
 * The render worker behind `<LiveExample id="recipesignintokens" />`.
 *
 * It runs the recipe's `OAuthClient` here, where an app runs it on the
 * application worker, against a provider and an API in memory whose
 * access tokens last two minutes. The person was remembered on the last
 * visit, so the screen opens signed in.
 */
const server = studioServer({ now: Date.now, lifetimeSeconds: 120 });
const { client, started } = rememberedClient(server, Date.now);

renderRoot(exampleRoot(createComponent(OrdersToPack, {})))
  .useChannel(Session, { source: sessionSource(client) })
  .useChannel(PackingQueue, { source: packingSource(client, started) });
