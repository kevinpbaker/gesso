---
'gesso-core': minor
'gesso-framework': minor
'gesso-testing': patch
---

A screen reader can scroll a Gesso app and step its values.

- **Scrolling.** The hidden element for anything that scrolls now scrolls itself, and the app follows it. A reader's cursor moving on to something out of sight brings it into view, its page commands work, and a lazy list makes the next rows as it is read. Before, only moving focus scrolled anything. A scroll container with no role and no label has a record of its own, without either.
- **Values.** "Increment" and "decrement" on a slider, and in Safari on a number field, now step that control, wherever focus is. The key Chrome and Safari make for it used to go to whatever had focus. A component of your own that answers the arrow keys needs only a role and a `valueNow`.

A scrolled frame also sends less: how far the container is scrolled, and no longer every row's box.

If you read `onSemantics` updates yourself, `boxes` no longer has what only scrolled. Take each container's place from `scrolls`, and add `scrolled` to a box to get one that a scroll does not change. `UiSemanticsAction` has the new actions `increment`, `decrement`, `scroll` and `key`.
