import { percent, type UiChild } from 'gesso-core';
import { Button, TextArea, TextInput } from 'gesso-components';
import { computed, internalState, Show } from 'gesso-framework';

// #region fields
/**
 * Writing to Juniper's support. Email and message are controlled, so
 * the form can check them; the order number keeps its own text. Enter
 * in the email field sends, as the button does; Enter in the message
 * starts a line.
 */
export function ContactSupport(): UiChild {
  const email = internalState('');
  const message = internalState('');
  const sent = internalState(false);
  // An empty error is no error: the field shows its description again.
  const emailError = computed(() =>
    email.value.length === 0 || email.value.includes('@') ? '' : 'An email address needs an @'
  );
  const ready = computed(() => email.value.includes('@') && message.value.trim().length > 0);
  const send = (): void => {
    if (ready.value) {
      sent.value = true;
    }
  };

  return (
    <column gap={12} padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <TextInput
        label="Email"
        placeholder="you@example.com"
        description="We reply within one working day."
        required
        value={email}
        error={emailError}
        onChange={next => (email.value = next)}
        onSubmit={send}
      />
      <TextInput label="Order number" defaultValue="#4987" />
      <TextArea
        label="Message"
        placeholder="What can we help with?"
        value={message}
        onChange={next => (message.value = next)}
        onSubmit={send}
      />
      <row gap={12} y="center">
        <Button label="Send" tone="accent" disabled={computed(() => !ready.value)} onClick={send} />
        <Show when={sent}>{() => <text text="Sent. Look out for our reply." color="textMuted" />}</Show>
      </row>
    </column>
  );
}
// #endregion fields
