---
'gesso-components': minor
'gesso-core': patch
---

`CodeEditor` edits source code: line numbers, colours for TypeScript, JavaScript and JSON (or a language of your own), several carets, undo, soft wrap, and the keys that comment, move, copy and delete lines. It draws only the lines in view, so a key takes as long in a file of 100,000 lines as in one of ten. Its handle selects, edits and scrolls, and gives `FindService` the text, so the find bar finds and replaces in the whole file. `codeTokens` holds its font and colours.

```tsx
<CodeEditor label="main.ts" value={source} language={typescriptLanguage} onChange={save} height={400} />
```

A focused `textInput` surface that scrolls now has Space typed into it. The key scrolled the surface by a page instead, and was never typed.
