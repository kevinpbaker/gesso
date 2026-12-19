import { percent, type UiChild } from 'gesso-core';
import { mentionCompletions, RichTextEditor, type RichTextCompletionSource } from 'gesso-components';

import { juniper } from './sample';

// #region sources
/** The team, mentioned by first name: `@kenji`. */
const TEAM = mentionCompletions(
  juniper.team.map(person => ({ handle: person.name.split(' ')[0].toLowerCase(), name: person.name }))
);

/** The inbox's tags, as a source written here: `#` opens it, and a pick is drawn as a chip. */
const TAGS: RichTextCompletionSource = {
  trigger: { character: '#' },
  label: 'Tag the note',
  empty: 'No tag by that name',
  options: [
    { value: 'orders', label: 'orders', detail: 'Something bought' },
    { value: 'classes', label: 'classes', detail: 'Bookings and the waitlist' },
    { value: 'wholesale', label: 'wholesale', keywords: ['trade', 'stockist'] }
  ],
  insert: tag => `#${tag.value}`,
  announce: tag => `Tagged ${tag.label}`,
  token: { sigil: '#', pattern: /[a-z]+/ },
  shortcut: { keys: '#', label: 'Tag the note' }
};

/** Declared once: the editor reads its sources when it mounts. */
const COMPLETIONS: readonly RichTextCompletionSource[] = [TEAM, TAGS];
// #endregion sources

// #region editor
/** An internal note on a support conversation, where the team mentions each other and tags the thread. */
export function SupportNote(): UiChild {
  return (
    <column padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <RichTextEditor
        label="Internal note"
        placeholder="Type @ to mention someone, # to tag"
        completions={COMPLETIONS}
        defaultValue="Replacement bowl is packed. @luca can you ship it today?"
        flexGrow={1}
      />
    </column>
  );
}
// #endregion editor
