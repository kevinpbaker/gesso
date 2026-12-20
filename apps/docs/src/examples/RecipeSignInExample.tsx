import { percent, type UiChild } from 'gesso-core';
import { Button } from 'gesso-components';
import { computed, RouterService, ShellService, Show, type ComponentContext, type Inputs } from 'gesso-framework';

import { Session } from './RecipeSignInAuth';

/** The two urls `OAuthClient.prepare` publishes before the click. */
export interface SignInUrls {
  readonly popup: string;
  readonly page: string;
}

// #region button
/** The two shell requests a sign-in makes. In an app, the `ShellService` itself. */
export type SignInShell = Pick<ShellService, 'openPopup' | 'redirect'>;

/**
 * Signs in through a popup, and through a full-page redirect where the
 * browser blocks the popup. The urls were made before the click, because
 * a popup asked for after slow work is refused.
 */
export async function signIn(urls: SignInUrls | null, shell: SignInShell): Promise<void> {
  if (urls === null) {
    return;
  }
  const opened = await shell.openPopup({ url: urls.popup, name: 'sign-in', width: 480, height: 640 });
  if (!opened) {
    shell.redirect(urls.page);
  }
}

export function SignInButton(_inputs: Inputs<object>, ctx: ComponentContext) {
  const session = ctx.channel(Session);
  const shell = ctx.inject(ShellService);
  return (
    <Button
      label="Sign in"
      disabled={computed(() => session.view.signIn.value === null)}
      onClick={() => void signIn(session.view.signIn.value, shell)}
    />
  );
}
// #endregion button

// #region callback
/**
 * The route a full-page redirect comes back to, `/auth/callback`. It
 * hands the code to the application worker and takes it out of the
 * address bar at once, so it is not in the history, a bookmark or a
 * screenshot.
 */
export function AuthCallback(_inputs: Inputs<object>, ctx: ComponentContext) {
  const session = ctx.channel(Session);
  const router = ctx.inject(RouterService);

  ctx.onMount(() => {
    const query = router.match.value?.query ?? {};
    if (query['code'] !== undefined && query['state'] !== undefined) {
      session.send.complete(query['code'], query['state']);
    }
    router.navigate('/', { replace: true });
  });

  return <text text="Signing you in…" textStyle="body" />;
}
// #endregion callback

// #region panel
/**
 * The studio admin's account panel: what the screen shows for each
 * status. It reads who is signed in and never a token. `signIn` is the
 * button, `<SignInButton />` in an app.
 */
export function AccountPanel(inputs: Inputs<{ signIn: UiChild }>, ctx: ComponentContext): UiChild {
  const session = ctx.channel(Session);
  const { status, user, error } = session.view;
  const signedOut = computed(() => status.value !== 'signedIn' && status.value !== 'exchanging');

  return (
    <column gap={12} padding={24} width={percent(100)} height={percent(100)} x="start">
      <text text="Juniper studio admin" textStyle="title" />
      <Show when={signedOut}>
        {() => (
          <column gap={12} x="start">
            <text text="Sign in with your studio account to see orders and stock." textStyle="body" color="textMuted" />
            <Show when={error}>
              {() => <text text={computed(() => error.value ?? undefined)} textStyle="bodySmall" color="danger" />}
            </Show>
            {inputs.signIn}
          </column>
        )}
      </Show>
      <Show when={computed(() => status.value === 'exchanging')}>
        {() => <text text="Signing you in…" textStyle="body" color="textMuted" />}
      </Show>
      <Show when={user}>
        {() => (
          <column gap={4} x="start">
            <text text={computed(() => user.value?.name)} textStyle="bodyLarge" />
            <text text={computed(() => user.value?.email)} textStyle="bodySmall" color="textMuted" />
            <Button label="Sign out" variant="outlined" marginTop={8} onClick={() => session.send.signOut()} />
          </column>
        )}
      </Show>
    </column>
  );
}
// #endregion panel
