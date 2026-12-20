import { percent, provided, type UiChild } from 'gesso-core';
import { Button, TextInput } from 'gesso-components';
import {
  bind,
  computed,
  internalState,
  liveInput,
  SharedValues,
  SharedValuesKey,
  sharedValue,
  Show,
  StartingInputs,
  type ComponentContext,
  type Inputs
} from 'gesso-framework';

// #region screens
/** The first screen of the shop's reset-password prototype: the email goes into a shared value. */
function ForgotPassword(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const email = sharedValue(ctx, 'email', '');
  const screen = sharedValue(ctx, 'screen', 'forgot');
  return (
    <column gap={12}>
      <text text="Forgot your password?" textStyle="title" />
      <TextInput label="Email" placeholder="you@example.com" {...bind(email)} />
      <row>
        <Button label="Send link" variant="filled" tone="accent" onClick={() => (screen.value = 'check')} />
      </row>
    </column>
  );
}

/** The second screen: it shows the email the first one was given, and can send the link again. */
function CheckEmail(inputs: Inputs<{ resent?: boolean }>, ctx: ComponentContext): UiChild {
  const email = sharedValue(ctx, 'email', '');
  const screen = sharedValue(ctx, 'screen', 'forgot');
  const resent = internalState(inputs.resent.value ?? false);
  liveInput('resent', () => resent.value);
  const sentTo = computed(() => `We sent a reset link to ${email.value === '' ? 'your email' : email.value}.`);
  return (
    <column gap={12}>
      <text text="Check your email" textStyle="title" />
      <text text={sentTo} textStyle="body" />
      <Show when={resent}>
        {() => <text text="Sent again. It can take a minute to arrive." textStyle="bodySmall" color="textMuted" />}
      </Show>
      <row gap={8} rowGap={8} flexWrap="wrap">
        <Button label="Resend link" variant="outlined" onClick={() => (resent.value = true)} />
        <Button label="Back" variant="plain" onClick={() => (screen.value = 'forgot')} />
      </row>
    </column>
  );
}
// #endregion screens

/** The two screens in order, as a design tool plays them: whichever the shared `screen` names. */
function ResetFlow(_inputs: Inputs<{}>, ctx: ComponentContext): UiChild {
  const screen = sharedValue(ctx, 'screen', 'forgot');
  const checking = computed(() => screen.value === 'check');
  return (
    <Show when={checking} otherwise={() => <ForgotPassword />}>
      {() => <CheckEmail />}
    </Show>
  );
}

/** A frame on the board: its name, an optional tool beside it, and the screen. */
function frame(name: string, screen: UiChild, action?: UiChild): UiChild {
  return (
    <column gap={6} width={percent(100)}>
      <row y="center" x="space-between" gap={8} minHeight={28}>
        <text text={name} textStyle="label" color="textMuted" />
        {action}
      </row>
      <column padding={16} borderRadius={8} borderWidth={1} borderColor="border" backgroundColor="surface">
        {screen}
      </column>
    </column>
  );
}

// #region board
/**
 * A board with two frames. The first plays the flow under one
 * `SharedValues`, so Check email shows what Forgot password was given.
 * The second draws Check email alone, at the moment after Resend link.
 */
export function PrototypeBoard(): UiChild {
  const values = new SharedValues();
  return (
    <column gap={16} padding={16} width={percent(100)} height={percent(100)} backgroundColor="background">
      {frame(
        'Reset password, played',
        <column provide={[provided(SharedValuesKey, values)]}>
          <ResetFlow />
        </column>,
        <Button label="Restart" variant="plain" size="small" onClick={() => values.reset()} />
      )}
      {frame(
        'Check email, sent again',
        <StartingInputs of={{ CheckEmail: { resent: true } }}>
          <CheckEmail />
        </StartingInputs>
      )}
    </column>
  );
}
// #endregion board
