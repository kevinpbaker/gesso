---
description: Follow the text size a person set in their browser, and hold the text that must fit a fixed shape at its written size.
---

# The browser's text size

A person who sets their browser's text size larger than the usual 16
pixels gets every string in a Gesso application drawn that much larger.
You need to do nothing for it. You decide only where text must keep its
written size, such as a label inside a dial of a fixed size.

The example stands in for the browser setting with a picker. Choose 24
px: the kiln card's text grows by half, and the temperature in the dial
stays as it was written:

<LiveExample id="textsize" height="220" />

<<< @/src/examples/TextSizeExample.tsx#card

## What grows

The scale is the browser's size over 16. At 20, it is 1.25: a 14-pixel
label is drawn at 17.5, with its line height and letter spacing, and so
is every run of a paragraph. The tree is laid out again at the new
size, as a page written in `rem` reflows.

Boxes keep the sizes they were given. Text in a row of a fixed height
can outgrow it, so give such rows a minimum height and not a height, or
read the scale and make room:

```ts
const textScale = ctx.inject(ShellService).textScale; // a cell: 1.25 at a browser size of 20
```

`ShellService.textScale` is on the [shell services](/structure/shell-services)
page with the rest of the service.

## When the setting is read

No browser event says the setting changed, because a person changes it
on the browser's own settings page. The shell reads it when the
application starts, and again each time the window comes back to the
front, which is the moment after a change.

## Holding text at its written size

`textScale` on any element sets the scale for everything inside it.
`textScale={1}` holds a subtree at its written size, as the dial in the
example does. Use it only for text that has to fit a shape it does not
control. Everything else should grow, because the person asked for it.

An application that wants none of it turns it off where it starts:

```ts
createApp({
  renderWorker: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
  textSize: 'fixed'
});
createSyncApp(Shop).textSize('fixed');
```

The default is `'browser'`.

## Next

[Semantics](/access/semantics) is how the same people reach the
application through a screen reader. [Text](/guide/text) covers how
the larger text wraps and sizes its boxes.
