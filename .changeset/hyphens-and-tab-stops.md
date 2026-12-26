---
'gesso-core': minor
'gesso-framework': minor
---

Text can be hyphenated. `hyphens="auto"` on a `<text>` breaks a word that does not fit its line by the rules of the text's language (`lang`), and draws the hyphen. Say which languages your app hyphenates, and each is loaded when a text first needs it:

```tsx
renderRoot(App).useHyphenation({
  en: () => import('gesso-core/hyphenation/en-us'),
  de: () => import('gesso-core/hyphenation/de')
});

<text text={description} lang="de" hyphens="auto" />;
```

There are rules for American and British English, Dutch, French, German, Italian, Portuguese and Spanish, and `hyphenator` from `gesso-core/hyphenation` makes one from any TeX patterns. An app that hyphenates nothing loads none of it.

A soft hyphen (`U+00AD`) in a text is now a place its word may break, with a hyphen drawn there, as in a browser. It was never broken before. `hyphens="none"` keeps it that way.

A tab in a text now reaches the next tab stop, every 8 spaces of its font or every `tabSize`, as in a browser. It was drawn one space wide. A `<text>` or a field that holds tabs is laid out differently from this version on.
