---
description: 'Add mentions, tags or any other suggestions to RichTextEditor with completion sources, and change its slash menu.'
---

# Mentions, tags and slash commands

The [RichTextEditor](/components/rich-text-editor) knows nothing about
people, orders or tags. You hand it completion sources, and each one
says what opens its list, where its suggestions come from, what a pick
writes, and how that text is drawn from then on. Without sources
nothing opens, and `@kenji` is plain text.

<LiveExample id="richtextmentions" height="360" />

<<< @/src/examples/RichTextMentionsExample.tsx#sources

Click at the end of the note and type a space and `@kenj`: the list
narrows to Kenji Arai, and Enter writes `@kenji`, drawn as a chip.
Type a space and `#trade`, and the tag source finds `wholesale` by its
keyword.

<<< @/src/examples/RichTextMentionsExample.tsx#editor

## A completion source

A `RichTextCompletionSource` has these fields:

| Field      | Type                                           | What it does                                                                                                                                     |
| ---------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `trigger`  | `RichTextTrigger`                              | What opens the list: `{ character: '@' }` typed where a word starts, or `{ prefixes, separator }`, a separator typed straight after a prefix.    |
| `options`  | `RichTextOption[]` or an Observable of them    | Suggestions the editor filters itself as the query is typed, ranked as [Combobox](/components/combobox#matching) ranks them. At most eight show. |
| `search`   | `({ prefix, query }) => Observable or Promise` | Suggestions found somewhere else, in place of `options`. An answer to a query typed past is dropped, and the last one stays up until the next.   |
| `label`    | `string`                                       | The list's accessible name: "Mention someone".                                                                                                   |
| `empty`    | `string`                                       | Shown when nothing matches. Default "No matches".                                                                                                |
| `width`    | `number`                                       | The list's width. Default 300.                                                                                                                   |
| `insert`   | `(suggestion) => string`                       | What a pick writes in place of the trigger and the query. Default the suggestion's `value`. A space follows it.                                  |
| `announce` | `(suggestion) => string`                       | What a screen reader hears once a pick is written. Default "Inserted" and the label.                                                             |
| `ends`     | `(query, matches) => boolean`                  | Whether the list closes as the query stands. `matches` is null for a search that has not been asked yet.                                         |
| `token`    | `{ pattern, sigil?, startsAt? }`               | How what a pick writes is drawn in the text from then on: as a chip, in `controlAccent` on `controlBackground`.                                  |
| `shortcut` | `{ keys, label }`                              | The source's line in `richTextShortcuts`.                                                                                                        |

Only a character typed opens a list. Text pasted, or a caret moved past
a trigger, does not, and `me@x.dev` opens nothing because the `@` is
not at the start of a word. When two sources share a trigger, the first
in the array wins. By default a list closes on a space straight after
the trigger, or on punctuation that leaves nothing matching, so
`@Kenji A` still finds Kenji Arai.

The `#` source in the example shares its character with markdown's
heading marker. That works because a heading needs a space after the
`#`, and a space straight after a trigger closes the list: `# ` at the
start of a line still makes a heading.

Two sources come ready-made:

- **`mentionCompletions(people)`** takes `{ handle, name }` pairs, or an
  Observable of them. It opens on `@`, filters by name and handle,
  writes `@handle`, announces "Mentioned" and the name, and draws the
  mention as a chip.
- **`referenceCompletions({ prefixes, search })`** opens on one of the
  prefixes and a dash, `PO-`, and asks `search` with the prefix and
  what is typed after the dash. It closes at the first character that
  is not a letter or a digit, writes the suggestion's value, announces
  "Linked" and the label, and draws a key such as `PO-112`, a wholesale purchase order, as a chip.

Either can be changed by spreading it:
`{ ...referenceCompletions(options), shortcut: { keys: 'PO-', label: 'Link a purchase order' } }`.

## Slash commands

`/` at the start of an empty paragraph opens a menu of block kinds. The
words after the slash filter it, by label first and then by keyword,
and choosing one turns the paragraph into that block. Each command shows
its markdown shortcut beside it, so the quick way is learned.

`RICH_TEXT_SLASH_COMMANDS` is the default list, every kind of block.
An application can pass its own: fewer kinds, other names, another
order. Each command still names one of the `RichTextBlockKind`s, since
a block is what a command makes:

```tsx
<RichTextEditor
  slashCommands={[
    { value: 'task', label: 'To-do', keywords: [], hint: '[ ]' },
    { value: 'h2', label: 'Section', keywords: ['heading'], hint: '##' }
  ]}
/>
```

## Keys while a list is open

While the slash menu or a completion list is open, it takes these
first, and they go no further:

| Key            | What it does                                                                               |
| -------------- | ------------------------------------------------------------------------------------------ |
| Typing         | Filters the list, or closes it when the source's `ends` says so                            |
| `Down`, `Up`   | Moves the highlight, wrapping at the ends                                                  |
| `Enter`, `Tab` | Picks the highlighted item. With nothing to pick, the key does what it does without a list |
| `Escape`       | Closes the list and leaves the text as typed                                               |

While an IME is composing, the arrows and Enter are its own, and no list
opens or closes over text that is not committed yet.

**Screen readers.** While the slash menu or a completion list is open over a block, that
block's field becomes a `combobox`, `expanded`, that `controls` the list,
with `autocomplete` set to `list` and the highlighted option as its
`activeDescendant`. Focus never leaves the block. The list is a
`listbox` named "Turn into" for the slash menu, or the source's `label`,
of `option`s numbered with `posInSet` and `setSize`, the highlighted one
`selected`. A suggestion's `detail` is the option's description.

What a pick did is said through a polite `status`: "Turned into Quote",
"Mentioned Kenji Arai", or the source's `announce`.

## Next

[Markdown in the editor](/components/rich-text-markdown) covers what
the editor does with each piece of markdown, the source view, the
clipboard and RichTextView.
