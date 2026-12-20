/**
 * What the live example on `recipes/signing-in.md` runs: the recipe's
 * real `OAuthClient`, against an identity provider that lives in memory,
 * because a documentation page has none to send a reader to. A dialog
 * stands in for the provider's popup window, and posts its answer on a
 * BroadcastChannel as the popup page in the recipe does.
 */
import { Button, Dialog } from 'gesso-components';
import { computed, internalState, type ComponentContext, type Inputs } from 'gesso-framework';
import { MemoryStorage } from 'gesso-framework/worker';
import { percent } from 'gesso-core';

import { isStill } from '../still';
import { challengeOf, OAuthClient, Session } from './RecipeSignInAuth';
import { signIn, type SignInShell } from './RecipeSignInExample';
import { juniper } from './sample';

/** The BroadcastChannel the stand-in popup answers on. The recipe's popup page uses `auth`. */
export const DEMO_CHANNEL = 'recipe-sign-in-demo';

/** How long the token exchange takes in the live example, so its "Signing you in…" step is visible. */
const EXCHANGE_MS = 700;

/** The person who signs in: the studio's owner. */
const owner = juniper.team[0];

/** An identity provider in memory: it binds each code to a PKCE challenge, and checks the verifier against it. */
export function demoProvider() {
  const challenges = new Map<string, string>();
  let issued = 0;

  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    await new Promise(resolve => setTimeout(resolve, isStill() ? 0 : EXCHANGE_MS));
    const body = Object.fromEntries(new URLSearchParams(String(init?.body)));
    const expected = challenges.get(body['code'] ?? '');
    if (String(input) !== 'https://id.example.com/token' || expected === undefined) {
      return new Response('invalid_grant', { status: 400 });
    }
    challenges.delete(body['code']!);
    if (expected !== (await challengeOf(body['code_verifier'] ?? ''))) {
      return new Response('invalid_grant', { status: 400 });
    }
    issued++;
    return Response.json({ access_token: `access-${issued}`, refresh_token: `refresh-${issued}`, expires_in: 3600 });
  }) as typeof globalThis.fetch;

  /** What the provider does when the person continues: a code bound to the url's challenge, and its state. */
  const approve = (authorizeUrl: string): { code: string; state: string } => {
    const query = new URL(authorizeUrl).searchParams;
    const code = `code-${challenges.size + issued + 1}`;
    challenges.set(code, query.get('code_challenge') ?? '');
    return { code, state: query.get('state') ?? '' };
  };

  return { fetch, approve };
}

/** The recipe's client, configured for the in-memory provider. */
export function demoClient(provider: ReturnType<typeof demoProvider>): OAuthClient {
  return new OAuthClient({
    authorizeUrl: 'https://id.example.com/authorize',
    tokenUrl: 'https://id.example.com/token',
    clientId: 'juniper-studio-admin',
    popupRedirectUri: 'https://admin.juniper.example.com/auth/popup.html',
    pageRedirectUri: 'https://admin.juniper.example.com/auth/callback',
    scope: 'openid profile email',
    storage: new MemoryStorage(),
    remember: false,
    profile: async () => ({ name: owner.name, email: owner.email }),
    fetch: provider.fetch
  });
}

/**
 * The sign-in button of the live example. It runs the recipe's `signIn`
 * with a stand-in for the shell, whose popup is a dialog, because a
 * documentation page has no provider to open.
 */
export function DemoSignInButton(
  inputs: Inputs<{ approve: (authorizeUrl: string) => { code: string; state: string } }>,
  ctx: ComponentContext
) {
  const session = ctx.channel(Session);
  const open = internalState(false);
  const standIn: SignInShell = {
    openPopup: () => {
      open.value = true;
      return Promise.resolve(true);
    },
    redirect: () => {}
  };

  const continueAs = (): void => {
    const urls = session.view.signIn.value;
    open.value = false;
    if (urls === null) {
      return;
    }
    const popup = new BroadcastChannel(DEMO_CHANNEL);
    popup.postMessage(inputs.approve.value(urls.popup));
    popup.close();
  };

  return (
    <column>
      <Button
        label="Sign in"
        disabled={computed(() => session.view.signIn.value === null)}
        onClick={() => void signIn(session.view.signIn.value, standIn)}
      />
      <Dialog
        open={open}
        width={300}
        title="Sign in to Juniper studio admin"
        description={`It will see your name and email address, ${owner.email}.`}
        onClose={() => (open.value = false)}
        footer={
          <row gap={8} x="end" width={percent(100)}>
            <Button label="Cancel" variant="plain" onClick={() => (open.value = false)} />
            <Button label="Continue" variant="filled" onClick={continueAs} />
          </row>
        }
      />
    </column>
  );
}
