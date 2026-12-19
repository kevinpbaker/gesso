---
description: "Find in an application's own text: the bar, the session behind it, what is searched, and how to search data that is not on screen."
---

# Find

The browser's find bar searches the DOM, and a canvas has none, so `Ctrl+F` over a Gesso application finds nothing. Find is the application's own: an engine that searches the same text a [selection](/interaction/selection) can cover, and a `FindBar` from `gesso-components` that drives it.

Open the bar with the button and type "glaze". The counter steps through the matches in the paragraphs. The section line above the heading says "Glazes" too, but it opts out, so it is not a match.

<LiveExample id="find" height="340" />

<<< @/src/examples/FindExample.tsx#page

## The bar

`FindBar` needs no wiring. It injects the session, shows itself while one is open, searches on every keystroke, and steps through the matches. It positions itself absolutely, so put it inside a `position="relative"` box: the bar then floats over the content instead of pushing the page down.

| Prop          | Type     | Default          | What it does                       |
| ------------- | -------- | ---------------- | ---------------------------------- |
| `inset`       | `number` | `12`             | Distance from the top and right    |
| `placeholder` | `string` | `'Find on page'` | The query field's placeholder text |

The counter reads `1 of 4` while there are matches and `No results` when there are none. The `Aa` toggle makes case matter.

| Key           | In the bar         |
| ------------- | ------------------ |
| `Enter`       | Next match         |
| `Shift+Enter` | Previous match     |
| `Escape`      | Closes the session |

A single-line field does not take Enter, so the bar can. The arrow buttons and the close button do the same three things with the pointer.

For assistive technology the bar is a `search` named "Find on page", the field is a `searchbox` named "Find", and the buttons are named "Match case", "Previous match", "Next match" and "Close find".

## The session

`FindService` holds the session. Inject it to open find from a menu or a toolbar, as the example's button does, or to build a bar of your own on the same state.

| State         | What it holds                              |
| ------------- | ------------------------------------------ |
| `open`        | Whether a session is running               |
| `query`       | The query the matches are for              |
| `matchCase`   | Whether case has to match                  |
| `matchCount`  | How many matches there are                 |
| `activeMatch` | Which one is active, from 1, or 0 for none |

| Action                     | What it does                                        |
| -------------------------- | --------------------------------------------------- |
| `openFind()`               | Starts a session and puts the caret in the field    |
| `close()`                  | Ends it and removes the highlights                  |
| `search(query, matchCase)` | Runs a query and makes the first match active       |
| `next()` / `previous()`    | Steps, wrapping at both ends                        |
| `setMatchCase(on)`         | Searches again with case mattering or not           |
| `refresh()`                | Runs the current query again over the tree as it is |
| `setField(node)`           | Registers the query field, as a `ref`               |

`setField` lets the session put the caret in the bar on the frame it opens. A tree's `ref`s fire before the runtime installs the find controller, so the service holds the node until the controller exists.

## What is searched

The corpus is the node tree: every string a selection could cover, in reading order. Text opts in and out of find exactly as it does for a selection, through [`selectable`](/interaction/selection#what-is-selectable). The bar cannot find itself: its counter opts out, and its field is an editable, which is not in the corpus.

- **A match is within one node.** A `<text>` is a paragraph, not a span, so there is no seam to cross.
- **Matches do not overlap.** "aa" in "aaa" is one match, as in a browser.
- **Case is ignored** until the `Aa` toggle or `matchCase` says otherwise.
- **Only drawn text counts.** A match in the part of a paragraph that `maxLines` cuts off is dropped, so the count never includes something the person cannot see.

## The active match

The active match is a real selection, made through the selection controller. It looks like any other selection, `Ctrl/Cmd+C` copies it, and showing it scrolls each scrolling ancestor until the match's first line is visible, with 8 px of room around it.

Every other match has a softer highlight: the theme's `secondary` at 30 per cent opacity, below the selection's `primary` at 35 per cent. `matchColor` on a node changes it. Both renderers draw the matches first and the selection over them.

`refresh()` keeps the person on the match they were on, if it is still there. Call it when your application changes text while a session is open: the matches do not follow text that changes under them, because watching every node would cost something every frame.

## The shortcut

`Ctrl/Cmd+F` opens a session and Escape closes one. They are keyboard defaults, so they run after your `onKeyDown` handlers. Find runs before the selection, so the first Escape closes the bar and a second one clears the match it left selected.

Cancelling the browser's own find is the shell's decision, because a render worker's answer comes too late to cancel a default. The shell takes `Ctrl+F` exactly while a `FindBar` is mounted: an application with a bar gets the shortcut, and one without keeps the browser's. `interceptFind` on `createApp` overrides that, `true` for a find of your own and `false` to leave the browser's in place.

```ts
createApp({ renderWorker: () => new Worker(url), interceptFind: true });
```

With the runtime on the main thread there is no worker in the way, and the platform adapter cancels whatever the application claimed. The example on this page runs in a render worker with the flag off, so it opens find from a button.

## A source of your own

A lazy list of fifty thousand rows has only a screenful of nodes, and the tree's engine cannot search rows that are not built. `setSource` hands the search to your data instead:

```ts
const find = ctx.inject(FindService);
ctx.onUnmount(
  find.setSource({
    search: (query, { matchCase }) => (matches = orders.search(query, matchCase)).length,
    activate: index => showOrder(matches[index]),
    clear: () => highlighted.next(null),
    // Optional: with these two, the bar offers replace.
    replace: (index, text) => (matches = orders.replace(matches[index], text)).length,
    replaceAll: text => orders.replaceAll(matches, text)
  })
);
```

The shortcut, the bar, the counter and wrapping stay the same; only the matching moves. A match is a number from 0, in the order the bar steps. Drawing it is the source's job, because its row may not be a node yet: `activate` scrolls to it (a [lazy list](/components/lazy-list) reveals an index) and marks it, and `clear` removes every mark when the session ends. `setSource` returns the function that removes the source, so pass it to `onUnmount`.

| State        | What it holds                                               |
| ------------ | ----------------------------------------------------------- |
| `canReplace` | Whether the source has `replace`, so the bar offers it      |
| `replacing`  | Whether the bar shows its replace field                     |
| `replaced`   | How many the last replace changed, or null before the first |

| Action             | What it does                                              |
| ------------------ | --------------------------------------------------------- |
| `openReplace()`    | Opens a session with the replace field showing            |
| `setReplacing(on)` | Shows or hides the replace field                          |
| `replace(text)`    | Replaces the active match, then makes the next one active |
| `replaceAll(text)` | Replaces every match and returns how many                 |

Replace exists only with a source. The tree's text is whatever the application drew, and only the application knows what a change means for the data behind it.

## Limits

- **The tree's engine searches only built nodes.** Rows a lazy list has not built are not searched. Give the session a source for those.
- **Closing leaves the last match selected**, as browsers do. The other highlights go with the session.
- **Not here:** whole-word and regular-expression queries, replace over the tree's own text, and match marks in a scrollbar.

## Next

[Shortcuts](/interaction/shortcuts) is where to give find, or anything else, a key of your own.
