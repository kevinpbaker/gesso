---
'gesso-core': patch
---

Letters typed fast into a field keep their order and none is lost, where the app hands the field's value back late. An app that keeps its state in a worker of its own (`value` from a channel, `onInput` to it) hands back "z" when "zq" is already typed: the field took it, dropped the "q", and put the next letter after the "z", so "zq7" became "z7q" or "z7". It happened on a busy computer, in any browser.

A value that is one the field reported, and has since typed past, is now left until the app catches up. Any other value is taken at once, as before. An app that means to put back a text typed a moment ago is heard once typing rests for half a second, or when the field is left. Undo and an open composition are kept through a late value too; each was dropped by one.
