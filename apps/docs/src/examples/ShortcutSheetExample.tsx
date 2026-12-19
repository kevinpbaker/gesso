import { percent, shortcut, shortcuts, UiShortcutRegistry, type UiChild } from 'gesso-core';
import { Button, KeyCap, ShortcutSheet } from 'gesso-components';
import { computed, internalState } from 'gesso-framework';

import { juniper } from './sample';

/** The newest conversations in the support inbox. */
export const THREADS = juniper.conversations.slice(0, 4);

// #region shortcut-sheet
/**
 * The support inbox, walked from the keyboard. Its keys live in one
 * registry, so `?` opens a sheet that lists exactly the keys that work
 * here; the reply editor's keys, which the editor handles itself, are
 * added as `entries`.
 */
export function InboxKeys(): UiChild {
  const registry = new UiShortcutRegistry();
  const open = internalState(false);
  const current = internalState(0);
  const move = (by: number) => () => {
    current.value = Math.min(THREADS.length - 1, Math.max(0, current.value + by));
  };
  const key = (keys: string, label: string, run: () => void) =>
    shortcut({ registry, keys, label, group: 'Inbox', scoped: false, run });

  return (
    <column
      modifiers={[
        shortcuts({ registry }),
        key('j', 'Next conversation', move(1)),
        key('ArrowDown', 'Next conversation', move(1)),
        key('k', 'Previous conversation', move(-1)),
        key('ArrowUp', 'Previous conversation', move(-1)),
        key('g g', 'First conversation', () => (current.value = 0))
      ]}
      gap={10}
      padding={20}
      width={percent(100)}
      height={percent(100)}
      backgroundColor="background"
      focusable>
      <row gap={8} y="center">
        <text text="Inbox" textStyle="title" flexGrow={1} />
        <Button label="Shortcuts" variant="plain" size="small" onClick={() => (open.value = true)} />
        <KeyCap keys="?" compact />
      </row>
      {THREADS.map((thread, index) => (
        <row
          key={thread.id}
          gap={8}
          padding={8}
          borderRadius={6}
          backgroundColor={computed(() => (current.value === index ? 'selectionBackground' : 'background'))}>
          <text
            text={thread.subject}
            flexGrow={1}
            maxLines={1}
            color={computed(() => (current.value === index ? 'selectionForeground' : 'text'))}
          />
          <text text={thread.status} textStyle="label" color="textMuted" />
        </row>
      ))}
      <ShortcutSheet
        registry={registry}
        shortcut="?"
        open={open}
        onOpenChange={next => (open.value = next)}
        entries={[
          { label: 'Bold', keys: 'Mod+B', group: 'Reply' },
          { label: 'Italic', keys: 'Mod+I', group: 'Reply' }
        ]}
      />
    </column>
  );
}
// #endregion shortcut-sheet
