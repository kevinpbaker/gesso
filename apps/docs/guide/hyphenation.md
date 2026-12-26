---
description: Break long words with a hyphen, by the rules of the language they are in.
---

# Hyphenation

A long word in a narrow column leaves a gap at the end of the line
before it, or runs out of the box. `hyphens="auto"` breaks it with a
hyphen instead, where its language allows one. Your app says which
languages it hyphenates, and each is loaded when a text first needs it.

Turn the switch off to see the same leaflet without it:

<LiveExample id="hyphenation" height="380" />

<<< @/src/examples/HyphenationExample.tsx#leaflet

## Give the app its languages

`useHyphenation` takes a loader for each language, beside
`renderRoot` in the render worker, or on `createSyncApp` in an app that
has none:

<<< @/src/examples/HyphenationExampleWorker.ts#languages

A language's rules are a file of their own, from 3 kB compressed (Italian) to 122 kB (German).
Nothing is loaded until a text with `hyphens="auto"` asks for its
language. The text is drawn without hyphens until then, and laid out
again when they arrive.

| Module                         | Language              |
| ------------------------------ | --------------------- |
| `gesso-core/hyphenation/de`    | German                |
| `gesso-core/hyphenation/en-gb` | English, as in the UK |
| `gesso-core/hyphenation/en-us` | English, as in the US |
| `gesso-core/hyphenation/es`    | Spanish               |
| `gesso-core/hyphenation/fr`    | French                |
| `gesso-core/hyphenation/it`    | Italian               |
| `gesso-core/hyphenation/nl`    | Dutch                 |
| `gesso-core/hyphenation/pt`    | Portuguese            |

They are the patterns TeX uses, from the
[hyph-utf8](https://github.com/hyphenation/tex-hyphen) project, and each
file carries its own licence. For another language, give its patterns to
`hyphenator` from `gesso-core/hyphenation`:

```ts
const danish = hyphenator({ patterns: '.ae3 .an3k …', left: 2, right: 2 });

renderRoot(App).useHyphenation({ da: async () => danish });
```

## Which language a text is in

[`lang`](/guide/text-language) on the text decides. A tag also answers
for the longer ones under it, so `en` hyphenates text in `en-GB` unless
you give that one its own. A text with no `lang` uses the first language
you listed. A text in a language you did not list is not hyphenated.

## Where a word breaks

A word is broken only when it does not fit whole on its line. A word of
fewer than five letters never is, and at least two letters stay on each
side, as in CSS.

A soft hyphen (`U+00AD`) in the text marks a place yourself, and needs
no language: `hyphens` is `manual` unless you set it, which breaks at
those and nowhere else. A word that has one breaks only there, under
`auto` too. That is how to correct a word the rules get wrong:

```tsx
<text text={'Juniper\u00adCeramics'} />
```

| `hyphens`              | A word breaks                                         |
| ---------------------- | ----------------------------------------------------- |
| `manual` (the default) | At the soft hyphens in the text                       |
| `auto`                 | There, and where the rules of the text's language say |
| `none`                 | At neither                                            |

`hyphens` belongs to the text it is set on and is not inherited. It does
nothing where `textWrap` is `none` or `char`.

## The hyphen is only drawn

The hyphen is not in the text. What a person selects and copies, what
find searches and what a screen reader is given is the text as you wrote
it. A [PDF](/rendering/printing) or [SVG](/rendering/export-svg) breaks its
lines at the same places as the screen.

## Next

[Rich text](/guide/rich-text) puts bold, italic, code and links inside
one paragraph, and hyphenates like any other text.
