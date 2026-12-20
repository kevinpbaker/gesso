import { createComponent, renderRoot } from 'gesso-framework';

import { exampleRoot } from './ExampleRoot';
import { listenForPopup, Session, sessionSource } from './RecipeSignInAuth';
import { DEMO_CHANNEL, demoClient, demoProvider, DemoSignInButton } from './RecipeSignInDemo';
import { AccountPanel } from './RecipeSignInExample';

/**
 * The render worker behind `<LiveExample id="recipesignin" />`.
 *
 * It runs the recipe's real `OAuthClient` here, where an app runs it on
 * the application worker, against a provider in memory. The account
 * panel is the recipe's own; only the sign-in button is the stand-in.
 */
const provider = demoProvider();
const client = demoClient(provider);
listenForPopup(client, new BroadcastChannel(DEMO_CHANNEL));
void client.start();

renderRoot(
  exampleRoot(
    createComponent(AccountPanel, { signIn: createComponent(DemoSignInButton, { approve: provider.approve }) })
  )
).useChannel(Session, { source: sessionSource(client) });
