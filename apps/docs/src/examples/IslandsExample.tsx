import { percent, type UiChild } from 'gesso-core';
import { Button, NativeInput } from 'gesso-components';
import { computed, internalState, IslandService, Show, type ComponentContext, type Inputs } from 'gesso-framework';

// #region islands
/**
 * A sign-in form whose two fields are native `<input>`s in one
 * `<form>`, so the browser's autofill and a password manager treat it
 * as a sign-in form. The canvas draws the labels, the frames, the
 * button and the screen after it. Nothing is sent anywhere: signing in
 * only swaps the form for the next screen, which is what Chrome reads
 * as a sign-in that worked.
 */
export function SignInIslands(_inputs: Inputs<Record<string, never>>, ctx: ComponentContext): UiChild {
  const islands = ctx.inject(IslandService);
  const email = internalState('');
  const password = internalState('');
  const signedInAs = internalState('');

  const signIn = (): void => {
    if (email.value === '' || password.value === '') {
      return;
    }
    // Submits the page's form as well, so a password manager offers to save.
    islands.submitForm('sign-in');
    signedInAs.value = email.value;
  };

  const form = (): UiChild => (
    <column gap={12}>
      <NativeInput
        form="sign-in"
        name="email"
        type="email"
        autocomplete="username"
        label="Email"
        placeholder="you@example.com"
        value={email}
        onChange={next => (email.value = next)}
        onSubmit={signIn}
      />
      <NativeInput
        form="sign-in"
        name="password"
        type="password"
        autocomplete="current-password"
        label="Password"
        value={password}
        onChange={next => (password.value = next)}
        onSubmit={signIn}
      />
      <Button label="Sign in" onClick={signIn} />
    </column>
  );

  const done = (): UiChild => (
    <column gap={12}>
      <text text={computed(() => `Signed in as ${signedInAs.value}`)} textStyle="body" color="text" />
      <Button
        label="Sign out"
        onClick={() => {
          signedInAs.value = '';
          password.value = '';
        }}
      />
    </column>
  );

  return (
    <column gap={16} padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <text text="Juniper Ceramics staff" textStyle="title" color="text" />
      <Show when={computed(() => signedInAs.value !== '')} otherwise={form}>
        {done}
      </Show>
    </column>
  );
}
// #endregion islands
