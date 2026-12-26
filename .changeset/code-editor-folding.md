---
'gesso-components': minor
---

`CodeEditor` folds and completes. An arrow beside a line folds the lines that start further in than it does, with Ctrl+Shift+`[` and `]` (Cmd+Option on a Mac) for the block the caret is in, and `fold`, `unfold` and `foldedLines` on its handle. `folding={false}` leaves the arrows out.

`completions` lists what can be written as a word is typed, after a `.` and at Ctrl+Space. Give it `wordCompletions`, the words of the file and the language, or a function of your own that answers with a list or a promise of one:

```tsx
<CodeEditor
  value={source}
  language={typescriptLanguage}
  completions={({ word, before }) => server.complete(word, before)}
/>
```

A third press on the last line of a file now selects it. It selected nothing.
