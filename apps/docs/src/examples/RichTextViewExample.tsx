import { percent, type UiChild } from 'gesso-core';
import { mentionCompletions, RichTextView, type RichTextCompletionSource } from 'gesso-components';
import { Each } from 'gesso-framework';

import { findTeamMember, juniper } from './sample';

/** The team, mentioned by first name, so `@luca` reads as a chip. */
const COMPLETIONS: readonly RichTextCompletionSource[] = [
  mentionCompletions(
    juniper.team.map(person => ({ handle: person.name.split(' ')[0]!.toLowerCase(), name: person.name }))
  )
];

/** The conversation the notes are on: a customer's chipped piece. */
const CONVERSATION = juniper.conversations.find(conversation => conversation.subject.startsWith('Chip'))!;

/** The team's internal notes on it, saved as markdown by the editor they were written in. */
const NOTES = [
  {
    id: 'note-1',
    authorId: 'tm-04',
    body: `Photos are in: the chip is **on the rim**, not a crack.

- [x] Photos saved to the order
- [ ] Refund the shipping

@luca can you send a replacement today?`
  },
  {
    id: 'note-2',
    authorId: 'tm-06',
    body: 'Packed and on the 3 pm pickup. Tracking is in the [shipping queue](https://juniper.example.com/shipping).'
  }
];

// #region view
/** The notes under a support conversation: each body is markdown, drawn read-only. */
export function ConversationNotes(): UiChild {
  return (
    <column gap={16} padding={20} width={percent(100)} height={percent(100)} backgroundColor="background">
      <text text={CONVERSATION.subject} textStyle="title" />
      <Each of={NOTES} by="id">
        {note => (
          <column gap={6} padding={12} borderRadius="medium" backgroundColor="surface">
            <text text={findTeamMember(note.authorId)?.name} textStyle="label" color="textMuted" />
            <RichTextView value={note.body} completions={COMPLETIONS} />
          </column>
        )}
      </Each>
    </column>
  );
}
// #endregion view
