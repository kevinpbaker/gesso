---
description: Say which language a text is in, so it is drawn, spellchecked and read aloud as that language.
---

# Text in another language

`lang` says which language a text is in, as a BCP 47 tag such as `ja`,
`zh-Hant` or `de-CH`. Set it on text that is not in the page's own
language. The canvas then draws that language's glyph forms, and
spellcheckers and screen readers treat the text as that language.

Choose a stockist below. Juniper's Tenmoku glaze is sold in Kyoto and in
Taipei, and its name, `天目釉`, is the same three characters in both
languages:

<LiveExample id="textlanguage" height="240" />

<<< @/src/examples/TextLanguageExample.tsx#tag

The name and the description take the stockist's language. The price
is not in either language, so it names none, and it is read in the
page's language.

## Where `lang` goes

Put `lang` on the text that is in that language. Unset means the
page's own language (`<html lang>`). `lang` is inherited, so a
container can set it for the plain text inside it:

```tsx
<column lang="ja" textStyle="body">
  <text text="鉄を多く含む黒褐色の釉薬。" />
</column>
```

A `textStyle` role on a text replaces the language it would inherit,
because a role holds none. So on a text that names a role, set `lang`
on the text itself, as the example does.

## What reads it

| Reader                      | What `lang` changes                                                         |
| --------------------------- | --------------------------------------------------------------------------- |
| The canvas                  | The glyph forms a font draws, where the font has more than one set          |
| The editable's hidden field | The language the platform's spellchecker uses; some input methods switch    |
| Hyphenation                 | The rules [`hyphens="auto"`](/guide/hyphenation) breaks a word by           |
| The semantics mirror        | The voice a screen reader reads the text in                                 |
| Layout                      | Another glyph can be another width, so a new `lang` lays the text out again |

The canvas is the visible one. Japanese and Chinese share the Han code
points, not the shapes, so a font that has both draws `天目釉` under
`ja` and under `zh-Hant` as two sets of glyphs. Both renderers pass
`lang`, and the WebGPU glyph atlas keeps a cell per language.

An editable takes it the same way:

```tsx
<editabletext value={note} lang="de-CH" spellCheck />
```

## Browsers that ignore it

The canvas half needs the engine's own `lang` on a 2D context. Chrome
and Edge have it from 136, Firefox from 151, and Safari does not (as of
2026-11). So in Safari, and on a Mac under Electrobun, which draws in
WKWebView, Han text takes the forms of the page's language whatever
`lang` says. The hidden field and the mirror still get it there.

A page that must draw the right forms in Safari names a font per
language, which works everywhere:

```tsx
<text text="天目釉" lang="ja" fontFamily="'Hiragino Sans', 'Noto Sans JP', sans-serif" />
<text text="天目釉" lang="zh-Hant" fontFamily="'PingFang TC', 'Noto Sans TC', sans-serif" />
```

Keep `lang` beside the family even so: the field and the mirror need
it, and the engines that do have it then agree with the font.

## Next

[Translating](/guide/translating) puts the whole interface into another
language, with catalogs and a locale the person can switch. For text
that is larger for one reader, see [the browser's text
size](/access/text-size).
