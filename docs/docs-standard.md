# The docs standard

This is the bar for every page and every live example on the docs site (`apps/docs`). A page that meets it scores 9 or 10 on the rubric at the end. Write to it, review against it, and change this file before you make an exception to it.

## Who reads the docs

- **A developer who is new to Gesso.** Most come from React, some from SwiftUI or Compose. They are sceptical, short of time, and they skim first.
- **A coding agent.** It reads the same pages as markdown through `llms.txt`. A page that is clear to a person is clear to an agent. An example that is out of date teaches the agent the old way.

## One job per page

Every page does one job, and its title names that job. When a page does two jobs, split it. When two pages do one job, merge them.

| Kind       | Where                         | Words of prose, at most | Its job                                                   |
| ---------- | ----------------------------- | ----------------------- | --------------------------------------------------------- |
| Start here | the first group in Learn      | 700                     | Take a newcomer one step further, in order                |
| Topic      | the other Learn groups        | 1,200                   | Explain one capability completely enough to use it        |
| Component  | Components                    | 900, plus prop tables   | Show one component, its common uses and how it behaves    |
| Recipe     | Recipes                       | 1,000                   | Build one small, complete screen that people really build |
| Reference  | Reference                     | no limit                | Be complete and correct; generated pages stay generated   |
| About      | About Gesso, the landing page | 800                     | Make one argument for Gesso, with proof                   |

Code blocks and tables do not count toward the limit. When a page goes over it, move the advanced part to a deeper page and link to it. Do not cut what a reader needs.

## The page template

```md
---
description: One sentence: what the reader can do after this page.
---

# A title that names the job

Two or three sentences: what this is and when you use it.

<LiveExample id="..." height="..." />

<<< @/src/examples/SomethingExample.tsx#region

## The first thing a reader needs

...

## The next thing

...

## Next

[The page that follows](/path) and why to read it next.
```

- **Lede:** say the point in the first two or three sentences. A reader who stops there still learns something true.
- **Example early:** the live example comes before the long explanation, not after it.
- **Order:** introduce a concept before you use it. Do not depend on a page that comes later in the reading order.
- **End with `## Next`:** a link to the next page in the sidebar's order, or to the page the reader most likely needs now.
- **Headings:** sentence case. A heading names what the section is about, not "Overview" or "Details".

### Component pages

Use this order:

1. What it is and when to use it, in one or two sentences.
2. A live example of the most common use.
3. The variants that matter, shown live, not only in a table.
4. The props that matter, in a table. The full list is on the API page.
5. Behaviour: keyboard, focus, what a screen reader announces, and what happens at a small width.
6. When to use a different component, with a link.

## Live examples

An example is the part of a page that a reader remembers. It must show the page's point on its own, without the prose.

### What every example does

- **It shows the page's point.** If the page is about a toast's Undo action, the example shows a toast with Undo. Remove features that the page does not talk about.
- **One example per job.** Do not reuse one example on several pages. Each page gets the example that shows its own point.
- **It looks like a real app.** Use the sample world below. Do not use toy names ("one, two, three", "Widget"), placeholder scores, or stunts such as a control that refuses every choice.
- **No debug text or meta copy in the canvas.** Do not show captions such as "Enter opened: nothing yet" or text that describes the example ("Toasts are drawn bottom left"). Put explanation in the prose.
- **It works at every size it is shown.** It must be readable at 340 CSS px wide, unless the page says it needs more room.
- **It follows light and dark.** Mount it inside `exampleRoot` (`src/examples/ExampleRoot.tsx`), and use theme tokens only.
- **It holds still for screenshots.** Anything that moves on its own starts only when `isStill()` is false (`src/still.ts`), and reads the clock through `stillNow()`.
- **It has a spec.** `SomethingExample.spec.ts` asserts what the page claims the example does, through `gesso-testing`.
- **Quoted code is a region.** When a page quotes part of an example, mark that part with `// #region name` and `// #endregion`. Quote the region, not the whole file, unless the whole file is the lesson.

### The current idioms

Every example uses these, unless the page itself teaches the older form:

| Write                                                          | Not                                                         |
| -------------------------------------------------------------- | ----------------------------------------------------------- |
| `computed(() => ...)`                                          | `.pipe(map(...))`, `combineLatest`, `derive(...)`           |
| `<Button label="..." variant="..." tone="..." />`              | a hand-styled `<button>` with padding, radius and `HOVER_*` |
| `textStyle="body"` and the other type-scale roles              | `fontSize={14}`, a weight and a line height on the element  |
| theme tokens: `backgroundColor="surface"`, `color="textMuted"` | hex values, `rgb(...)`, or palette numbers                  |
| `<Each of={...} by={...}>` and `<Show when={...}>`             | `obs.pipe(map(items => items.map(...)))` with keys by hand  |
| `function Name(): UiChild` when there are no inputs            | `(_inputs: Inputs<{}>, _ctx: ComponentContext)` when unused |
| a component from `gesso-components` when one exists            | the same control built again from elements                  |

RxJS stays where the page is about streams: channels, services, and data that arrives from outside. A plain value that depends on other values is a `computed`.

### The sample world

Examples share one invented company, so the data is consistent and reads as real:

**Juniper Ceramics** is a small pottery studio and shop. It has:

- **Products:** mugs, bowls, plates, planters and glazes, with names such as "Speckled mug", "Fog bowl" and "Moss planter", prices in dollars, and stock counts.
- **Customers and orders:** names from many cultures, order numbers such as `#4821`, statuses (Paid, Packed, Shipped, Delivered, Refunded).
- **A support inbox:** conversations with a subject, a status (Open, Waiting, Resolved) and tags (Orders, Classes, Wholesale).
- **Classes:** wheel-throwing and glazing classes on a weekly schedule, with seats and a waitlist.
- **A team:** about six people with roles (Owner, Studio lead, Support, Shipping).
- **Numbers:** monthly sales, orders per day, and stock levels for charts and dashboards.
- **Its systems:** a payments API and a shipping queue, for logs, metrics and anything live.

Step 2 of the docs plan puts this data in one shared module under `src/examples/sample/`. Take data from there and do not invent a second set. Use another domain only when the page needs one (an editor, a map, a game), and keep it as real.

Do not name real companies, products or people. Use invented names.

## Writing

- **Plain and concrete.** Short sentences, active voice, present tense, and "you" for the reader. Say what happens, then why, once.
- **No hype words:** not blazing, seamless, powerful, effortless, simply or just. A figure or an example makes the point instead.
- **No em dashes.** `check-docs` fails on them. Use a colon, a comma, parentheses or a new sentence.
- **Spelling:** British, as the site already uses (colour, behaviour, sceptical).
- **Code in backticks:** identifiers, props, file names, commands and keys.
- **Figures are true and checked.** Wrap a number that the repo can prove in a `<!-- proof:name -->` marker, so `scripts/proof-figures.ts` checks it. Do not write a number you cannot check.
- **Say it once.** When another page already explains something, link to it in one sentence. Do not explain it again.
- **Limits are honest.** Say what does not work yet in the page that covers it, in one sentence. Do not hide a limit, and do not apologise for it.

## The rubric

Score a page out of 10, one point for each line it meets. A page passes at 9 or 10.

| #   | Criterion        | The page gets the point when                                                                        |
| --- | ---------------- | --------------------------------------------------------------------------------------------------- |
| 1   | One job          | Its title names one job and the page does only that job                                             |
| 2   | Length           | Its prose is inside the budget for its kind                                                         |
| 3   | Accurate         | Every API, import, command, version, figure and claim is true of the repo today                     |
| 4   | Example shows it | A live example shows the page's point on its own, or the page is a kind that needs none (Reference) |
| 5   | Current idioms   | Every example and snippet uses the current idioms in the table above                                |
| 6   | Real-looking     | Examples use the sample world or a real domain, with no toy data, stunts, debug text or meta copy   |
| 7   | Clear order      | Concepts come before they are used, terms are defined, and nothing depends on a later page          |
| 8   | Skimmable        | The lede says the point, the example comes early, and the headings tell the story on their own      |
| 9   | Said once        | Nothing repeats another page; it links instead                                                      |
| 10  | Connected        | It ends with `## Next`, links to the deeper pages, and sits in the right sidebar group              |

- **An inaccuracy caps the score at 5.** A wrong command or a removed API costs a reader more than a long paragraph does.
- **Judge the page as the reader sees it.** Open it in the browser, run the example, and read the markdown that `llms.txt` serves.

### The scoreboard

Step 3 scores every page into `docs/docs-scoreboard.md`, one row per page:

| Page | Kind | Score | Criteria missed | The one fix that adds the most |
| ---- | ---- | ----- | --------------- | ------------------------------ |

A reviewer scores a page cold, without the author's notes. A page that scores under 9 goes back to its author with the missed criteria.

## Checks that keep it true

Step 5 adds these to `scripts/check-docs.ts`, so a page cannot fall back below the bar without CI saying so:

- Examples must not contain `.pipe(`, `derive(`, `HOVER_` or `fontSize={`, except in files that a page about streams quotes.
- Every page in Learn ends with a `## Next` section.
- A Learn page warns when its prose goes over the budget for its kind.
- Every component page has at least one `<LiveExample>`.
- No page names a product from the list of banned names.
