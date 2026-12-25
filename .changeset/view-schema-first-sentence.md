---
'gesso-framework': minor
---

A `<channel>_view` tool's output schema now gives each view key its type and the first sentence of its description, and what is inside a key (a list's items, an object's fields) its types alone. One application's view schema was 17 KB in the tool list that every agent session reads; it is 8 KB now. `viewFieldsText(token)`, new in `gesso-framework/agent`, gives each key and each field inside it with its whole description (keys marked `@hidden` left out), so the application can serve it where its agents read guides. `briefSchema` and `firstSentence` are exported too.
