---
'gesso-framework': patch
---

A container no longer throws for a child of white space only. JSX keeps the space between two things on one line as a child, so `<text>a</text> {/* note */}` in a column gave the column a `' '` string child, and the whole component drew nothing. CSS draws no white space between a flex container's items, so a container now drops it, as it drops `null` and booleans. Any other string still throws: words go in a `<text>`.
