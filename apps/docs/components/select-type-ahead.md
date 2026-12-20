---
description: 'How a Select finds an option from the letters typed, and when a letter goes to the page instead.'
---

# Type-ahead in a select

A [Select](/components/select) jumps to an option when someone types
the start of its label, open or closed. This page says how that search
runs, so you can predict where a letter lands, and when a letter goes
to the page's shortcuts instead.

<LiveExample id="selecttypeahead" height="420" />

<<< @/src/examples/SelectTypeAheadExample.tsx#type-ahead

Tab onto either select and type. The table below gives what each
key does to these two lists.

## The search

Type-ahead follows the WAI-ARIA listbox pattern. Characters typed less
than half a second apart are one search, matched case-insensitively
against the start of each label that can be chosen. A pause of half a
second ends it, and the next character starts a new one. Opening or
closing the list ends it too.

The search runs from the current option onward and wraps at the end of
the list. The current option is the highlight while the list is open
and the value while it is closed. A search one character long starts
after the current option, and a longer one starts on it.

The Glaze list above holds Ash white, Celadon, Fog, Moss, Shino,
Speckled oat and Tenmoku. Each row is typed into the closed list after
a pause:

| Glaze before | Keys    | Glaze after  | Why                                                             |
| ------------ | ------- | ------------ | --------------------------------------------------------------- |
| Celadon      | `s`     | Shino        | One character searches after the current option                 |
| Shino        | `s`     | Speckled oat | So the same letter again walks the options that start with it   |
| Speckled oat | `s`     | Shino        | The walk wraps at the end of the list                           |
| Celadon      | `s` `h` | Shino        | A longer search starts on the current option, so it stays       |
| Celadon      | `s` `p` | Speckled oat | `sp` matches only Speckled oat                                  |
| Celadon      | `s` `s` | Speckled oat | No label starts with `ss`, so a repeated letter is still a walk |

A list opened with nothing chosen counts from before its first option,
so `s` lands on Shino, as it does while closed.

While a search is under way a space is part of it, so typing `tall p`
into Product reaches Tall planter past Tall latte mug rather than
choosing Tall latte mug at the space. With no search running, `Space`
opens the list or chooses, as [the keyboard
tables](/components/select#behaviour) say. While closed, a space that
would make a search match nothing opens the list after all.

Closed, a search commits the value outright without ever drawing the
list, a step at a time: `s` then `p` chooses Shino and then Speckled
oat. Open, it only moves the highlight, and `Enter` still has to
take it. A character that matches nothing leaves the highlight or the
value where it is; open it still becomes part of the search, closed it
is left to the page's shortcuts, as described below.

## Disabled options

The walk moves over the options that can be chosen, and the highlight is
painted on the row it lands on, so what `Enter` takes is always the row
the highlight is on. Opening the list highlights the chosen option, or
the first one that can be chosen when the value matches nothing
available, and the arrows, `Home` and `End` all keep to that subset.
Type-ahead does too: a letter matches only options that can be chosen.

A disabled row refuses a press as well, so nothing a pointer can do
chooses an option the keyboard cannot reach.

## Type-ahead and the page's shortcuts

A letter the select uses is the select's: it is consumed, so a page's
single-letter [shortcut](/interaction/shortcuts) on the same key does
not also run. With the list open that is every printed character,
whether or not an option starts with it, because the list has the
keyboard to itself and a shortcut acting on the page behind it would be
acting on something the reader can't see. With the list closed it is
only a letter that picks an option; one that picks nothing goes on to
the shortcuts. A key held with `Ctrl`, `Cmd` or `Alt` is never
type-ahead, so `Mod+K` is a shortcut wherever focus is.

## Next

[Combobox](/components/combobox) is the answer when the list is too
long to find things by their first letters: it filters as you type.
