import { BehaviorSubject } from 'rxjs';

import { Button } from 'gesso-components';
import { createComponent, renderRoot } from 'gesso-framework';

import { isStill } from '../still';
import { exampleRoot } from './ExampleRoot';
import { Session, type SessionStatus, type SignedInUser } from './RecipeSignInAuth';
import { AccountPanel } from './RecipeSignInExample';
import { juniper } from './sample';

/**
 * The render worker behind `<LiveExample id="recipesignin" />`.
 *
 * A documentation page has no identity provider to send a reader to, so
 * the session here is a stand-in for `OAuthClient`: Sign in goes straight
 * to the exchange, with no popup, and signs in as the studio's owner. In
 * an app, `AccountPanel` gets `SignInButton`, and the session is served
 * from the application worker.
 */
const owner = juniper.team[0];
const status = new BehaviorSubject<SessionStatus>('signedOut');
const user = new BehaviorSubject<SignedInUser | null>(null);
const EXCHANGE_MS = 900;

function signIn(): void {
  status.next('exchanging');
  setTimeout(
    () => {
      user.next({ name: owner.name, email: owner.email });
      status.next('signedIn');
    },
    isStill() ? 0 : EXCHANGE_MS
  );
}

renderRoot(
  exampleRoot(createComponent(AccountPanel, { signIn: createComponent(Button, { label: 'Sign in', onClick: signIn }) }))
).useChannel(Session, {
  source: {
    view: {
      status,
      user,
      signIn: new BehaviorSubject<{ readonly popup: string; readonly page: string } | null>(null),
      error: new BehaviorSubject<string | null>(null)
    },
    commands: {
      complete: () => {},
      signOut: () => {
        user.next(null);
        status.next('signedOut');
      }
    }
  }
});
