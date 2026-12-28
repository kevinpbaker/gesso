import { percent, type UiChild } from 'gesso-core';
import { Button, Checkbox, TextInput } from 'gesso-components';
import { bind, computed, internalState } from 'gesso-framework';

// #region waitlist
/** People already waiting for a seat in the class. */
const WAITING = 3;

/**
 * A place on the waitlist for Juniper's full glazing class: a name, a
 * choice, and a button that waits for the name.
 *
 * The browser test on the same page works through it. As on the testing
 * page, nothing here is written for the test: it finds each control by
 * the role and the name a screen reader would read.
 */
export function Waitlist(): UiChild {
  const name = internalState('');
  const texts = internalState(false);
  const joined = internalState('');
  const join = () => {
    joined.value = `${name.value.trim()} is number ${WAITING + 1} on the waitlist${texts.value ? ', by text' : ''}.`;
  };

  return (
    <column gap={14} padding={20} width={percent(100)}>
      <text text="Glazing basics is full" textStyle="title" />
      <TextInput label="Your name" {...bind(name)} />
      <Checkbox label="Text me when a seat opens" {...bind(texts, 'checked')} />
      <Button
        label="Join the waitlist"
        selfX="start"
        disabled={computed(() => name.value.trim() === '')}
        onClick={join}
      />
      <text role="status" text={joined} textStyle="bodySmall" color="textMuted" />
    </column>
  );
}
// #endregion waitlist
