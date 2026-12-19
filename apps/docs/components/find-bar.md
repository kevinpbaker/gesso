---
description: 'FindBar: the bar Ctrl+F opens over a Gesso app, stepping the matches a find session found.'
---

# FindBar

`FindBar` is the bar that Ctrl/Cmd+F opens over a Gesso app: a field, a count of what it matched, and buttons that step through the matches. The browser's own find cannot search a canvas, so declare one `FindBar` near the root of a screen and the shortcut has somewhere to go.

<LiveExample id="findbar" height="340" />

<<< @/src/examples/FindBarExample.tsx#findbar

Press "Find", or Ctrl/Cmd+F with the canvas focused, and search for `bowl`. Enter steps forward, Shift+Enter steps back, and Escape closes the session. The thread does not move when the bar opens.

What counts as a match, and what an active match does to the selection, is on the [find](/interaction/find) page. This page is the bar.

## Props

| Prop          | Type     | Default          | What it does                                     |
| ------------- | -------- | ---------------- | ------------------------------------------------ |
| `inset`       | `number` | `12`             | Distance from the top and right edges.           |
| `placeholder` | `string` | `'Find on page'` | The prompt in the query field while it is empty. |

Both are read once, when the component is built, so pass plain values.
`FindBar` takes none of the shared layout props: it places itself.

There is nothing else to configure, and no `open` prop. The bar is
bound to the find session, which is the framework's, so there is
nothing for the application to own.

## Where to put it

`FindBar` positions itself absolutely against the nearest positioned
ancestor, at `inset` from the top and right edges. Put it at the root
of the screen, in a box that is `position="relative"`, beside the
content rather than inside it:

```tsx
<box width={percent(100)} height={percent(100)} position="relative">
  {page}
  <FindBar />
</box>
```

Floating over the page rather than sitting in the flow is deliberate:
opening a find must not reflow the text the reader is looking for. The
spec beside the example asserts the first paragraph does not move when
a session opens.

Declare it once. There is one find session, so two bars would be two
views of it at the same inset, drawn on top of each other.

## Opening a session

The framework binds Ctrl/Cmd+F and Escape, so a session opens and closes without anything in your screen listening for a key. The bar shows itself while a session runs, puts the caret in its field, and leaves the semantics tree while it is hidden. Closing a session clears its query.

To open one yourself, as the example's button does:

```tsx
const find = ctx.inject(FindService);
<Button label="Find" onClick={() => find.openFind()} />;
```

In a render worker, the shell takes Ctrl/Cmd+F from the browser while a `FindBar` is mounted. This page's example is embedded in a page that keeps its own find, so the button is the reliable way in here.

## Replace

Given a [find source](/interaction/find#a-source-of-your-own) that can
replace, the bar grows a second row: a field for the replacement,
Replace and Replace all, and what the last one did ("Replaced 12"). A
toggle at the bar's start (`⌄`) shows and hides that row, and
`FindService.openReplace()` opens the bar with it showing, for an
application's own Find and Replace shortcut. With no source, or one
that cannot replace, neither the toggle nor the row is there.

`Aa` beside the counter makes case matter, for the tree and a source
alike.

## Behaviour

The bar is a row of ordinary tab stops: the query field, the two step buttons, then the close button. These keys are bound on the field:

| Key             | What it does               |
| --------------- | -------------------------- |
| `Enter`         | Goes to the next match     |
| `Shift`+`Enter` | Goes to the previous match |
| `Escape`        | Closes the session         |

In the replace field, Enter replaces the active match and goes to the next, and Mod+Enter replaces every match. Both directions wrap.

| What    | What a screen reader is told                                                                                    |
| ------- | --------------------------------------------------------------------------------------------------------------- |
| Bar     | `search`, named `Find on page`                                                                                  |
| Field   | `searchbox` named `Find`, whose value is the query                                                              |
| Buttons | `Match case` (pressed while on), `Previous match`, `Next match` and `Close find`                                |
| Replace | A `Replace` toggle, expanded while its row shows; a `textbox` named `Replace with`; `Replace` and `Replace all` |
| Counter | Plain text, `n of m` or `No results`, read when the reader reaches it rather than on every keystroke            |

At every width the bar floats at `inset` from the top and right edges, over the content, so a narrow screen loses no layout to it.

## When to use something else

- For a field that filters a list as you type, use a [TextInput](/components/text-input) and filter the list yourself.
- To search commands rather than text, use a [CommandPalette](/components/command-palette).

## Next

[Checkbox](/components/checkbox) starts the Inputs group: a box that is on or off, for a value a form submits.
