---
'gesso-core': minor
'gesso-framework': minor
---

Misspelled words are marked in a field with `spellCheck`, which a `TextArea` has on. The marks are the browser's own, in Chromium, Firefox and WebKit, in the language of `lang`. The browser always checked the field's text, but in a hidden element, so nobody saw the marks.

Browsers tell no page which words are misspelled, so the shell lays its own text field over the one being edited, see-through but for the marks. Only the field being edited shows them, and Chrome and Edge start once something is typed in it. A field with runs of different fonts, sizes or weights shows none. The code loads with the first such field.

`EditingState` has a new `look`, which says how the text of a spellchecked field is laid out. A shell of your own can ignore it.
