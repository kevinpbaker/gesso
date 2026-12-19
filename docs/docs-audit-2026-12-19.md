# Docs audit: messaging and examples, 2026-12-19

Is the docs site's first pass still good? No. Gesso changed after 2026-10. The docs did not change with it. Most example files were last changed between 2026-09-19 and 2026-10-20. The README changed its positioning on 2026-11-22. The docs site still uses the positioning from 2026-09.

This note lists what is wrong, most urgent first. Three read-only audits found these items: messaging, the newcomer path and the examples. The counts below were checked again by hand.

## 1. Wrong facts: fix now

Status: fixed in commit 5b177c92, except comments in `packages/create-gesso-app/bin/create-gesso-app.ts` that still say `^0.1.0`. "Eight scripts" was correct: the text fixtures cover eight scripts in seven font faces.

These are small edits. Each one is wrong today.

- `apps/docs/guide/installation.md:41-49` pins every package at `^0.2.1`. The packages are at 0.12.0. On 0.x a caret pins the minor, so a reader who copies this gets 0.2.x.
- `apps/docs/guide/installation.md:38-52` shows a by-hand setup that cannot run. It has no `scripts`, no `gesso-vite-plugin`, no `vite.config.ts` and no `typescript`, and then it says `npm run dev`. Fix it or remove it and point to the scaffold.
- `apps/docs/guide/installation.md:7` says "four packages". There are ten. Line 142 names `app.render.worker.ts`, but the scaffold uses `worker.ts`.
- `apps/docs/.vitepress/theme/HomePage.vue:365` shows `pnpm create:app my-app`. That is the repo's own script. Readers run `pnpm create gesso-app my-app`.
- `HomePage.vue:163` says "Thirty-nine components". There are 58. `scripts/proof-figures.ts` does not scan `HomePage.vue`, so nothing caught it.
- `apps/docs/guide/is-gesso-for-you.md:63-64` calls a Bluesky and Wikimedia firehose reader "the flagship". That app is no longer in the repo.
- `is-gesso-for-you.md:80-81` points to a table on the landing page. The table is at `/guide/why-gesso#what-is-measured`.
- `apps/docs/guide/what-is-gesso.md:89-91` says a deep text change re-measures three nodes and that CI asserts it. CI asserts fewer than 20 (`LayoutEngine.budget.spec.ts:168-181`).
- `README.md:351` says "All eight packages are on npm at 0.9.0". There are ten, at 0.12.0. The package table (334-343) leaves out `gesso-react` and `gesso-sync`.
- `README.md:15` says Mac, Windows and Linux. `README.md:112` says Windows "Builds; not yet run".
- `apps/docs/tooling/create-gesso-app.md` does not match the template. It says `src/worker.ts` is one line, but the file is about 20 lines. It still pins `^0.1.0` (99-100) and leaves out files.
- `apps/docs/guide/inputs-and-outputs.md:40-52` and `InputsOutputsExample` teach `derive`, which is `@deprecated`.
- These figures disagree between pages:
  - Script count: "eight" in `HomePage.vue:153` and `why-gesso.md:145`, "seven" in `README.md:276`.
  - Blocking demo length: three seconds in `why-gesso.md:30-39`, five seconds in `is-gesso-for-you.md:19-21`.
  - Mockz URL: `mockz.app` on the home page, `design.mockz.app` in the README.
  - Sheets: "gessosheet" with "1,000,000 cells" on the home page, "Gesso Sheets" with "five sheets" in the README.
- `apps/docs/appearance/motion.md` names HighGuide, a BudSense product. Change it to a neutral sample name. Segue and Audius also appear on about 10 pages.

## 2. Messaging

**Two positionings.** The README says "Fast apps your AI can drive. On the web and the desktop." The docs say "SwiftUI and Compose, for the web" and "Native-grade apps, built on the web". The old line is in:

- `HomePage.vue:38-40`
- `apps/docs/index.md:3`
- the config `description`
- `what-is-gesso.md:7`
- `why-gesso.md:12-16`
- the `gesso-framework` and `create-gesso-app` package descriptions

Choose one line and use it everywhere.

**The hero lists mechanisms.** It says "components that run once, a real layout engine with typed props, and a theme instead of CSS". It does not say who Gesso is for or what it gets them. "Native-grade" is not defined anywhere.

**Strengths that are missing.** Desktop (Electrobun) is one of the README's three pillars, but it is not on the home page. These are in no pitch page:

- `gesso-react`: adopt one panel at a time, so React becomes a host instead of a rival.
- `gesso-sync`: editing together.
- `EmbeddedScreen`.
- The README's best agent line ("no model, no API key and no AI bill").

**Too much, said too often.** The pitch is about 11,200 words over 6 surfaces:

| Surface          | Words |
| ---------------- | ----- |
| README           | 4,524 |
| why-gesso        | 1,954 |
| built-for-agents | 1,648 |
| what-is-gesso    | 1,408 |
| home page        | 845   |
| is-gesso-for-you | 802   |

These ideas appear 3 to 6 times each:

- the stuttering pointer
- nothing to memoise
- nothing for a crawler
- the MCP pitch
- five minutes to start
- where to use Gesso and where not

**Proposed core message** (draft):

> Gesso is a TypeScript UI toolkit for apps that work hard, such as editors, dashboards, simulations and tools, on the web and the desktop. It draws the whole interface from a worker, so your code can compute as much as it needs and the app never drops a frame. Every Gesso app is also an MCP server, so your users' own AI can read and drive it with nothing more to write. You can add it to an existing React app one panel at a time, or ship it as a native window with Electrobun.

**Structure fixes:**

- Merge `why-gesso` and `is-gesso-for-you` into one page, "Why Gesso, and when not". Keep the limits only there.
- Cut `what-is-gesso` to about 500 words: what Gesso is, how it works, one link per topic.
- Cut the home page to five parts: hero, three pillars, showcase, model, start.
- Add a React column to the SwiftUI and Compose mapping table. Most readers come from React.

## 3. The newcomer path

- The scaffold's first screen uses `defineChannel`, `ShellService`, `agentConfirm`, `ContextMenus`, `FindBar` and `AgentActivityToast`. The docs teach channels last, and they use `channel<V,C>()`. Add a "the files you got" section after Installation, or slim the template down to the counter.
- `counter.md:9` says `text` is bound to an Observable, but the example binds a `computed`, which no page has explained yet.
- `cells-and-bindings.md:126-128` says a value binding has no reason to use `pipe`. The examples, the scaffold and `AGENTS.md:55` all use `pipe(map)`. Choose one style.
- `lists-and-conditionals.md:40` and `:101` read as a contradiction about when a row is rebuilt.
- `lists-and-conditionals.md:109-118` repeats `cells-and-bindings.md:132-142`.
- Its example component `Row` hides gesso-core's `Row`.
- `cells-and-bindings`, `lists-and-conditionals` and `inputs-and-outputs` have no Next link. `layout-basics` jumps to Text.
- Some pages are too long:
  - `cells-and-bindings` (2,452 words): end it after `select`. Move `batch`, `fanOut` and its benchmark table, `sharedValue` and `liveInput` to deeper pages.
  - `components-run-once` (1,474 words): move the gotcha list and `ctx.bounds`/`environment` out.
  - `inputs-and-outputs`: move `controlled()` to a "Building controls" page.

| Page                     | Words | Verdict                   |
| ------------------------ | ----- | ------------------------- |
| what-is-gesso            | 1,408 | trim                      |
| installation             | 762   | rewrite                   |
| counter                  | 360   | keep, fix                 |
| components-run-once      | 1,474 | trim                      |
| cells-and-bindings       | 2,452 | trim heavily              |
| lists-and-conditionals   | 751   | keep, fix                 |
| layout-basics            | 1,048 | trim                      |
| inputs-and-outputs       | 906   | rewrite                   |
| state-and-services       | 1,463 | trim, use `defineChannel` |
| tooling/create-gesso-app | 1,141 | rewrite                   |

## 4. Examples

**Old style everywhere:**

- 75 of the example files derive with RxJS `pipe(map)` or `combineLatest`. Only 12 use `computed`, which has been the public idiom since decision 0062 (2026-09-03).
- 54 files hand-style a `<button>` with `HOVER_*` tokens and a nested `<text>`. `components/button.md` says this is exactly the pattern `Button` replaces.
- 79 files write `fontSize` numbers, 326 times. Only 16 use `textStyle`. `counter.md` says numbers on elements are the exception.
- No example uses `<Each>` or `<Show>`. The page that teaches them, `lists-and-conditionals`, has no live example.
- Most examples carry `(_inputs: Inputs<{}>, _ctx: ComponentContext)` boilerplate. The newer ones use `function X(): UiChild`.

**Weak first impressions:**

- The home page hero is 12 first names with "scores", two hand-made buttons and debug captions ("Enter opened: nothing yet").
- The home page model panel's footer talks about a `primary` token that the sample does not use.
- The factory counter in `why-gesso` breaks the Button and token rules.
- No page shows the blocking demo: a thread busy while the UI stays smooth. `what-is-gesso` argues it with no demo. `WorkersExample` is a text field and a clipboard button.

**Examples that do not show what the page says:**

- `button`: no live example at all.
- `toast`: no `action`, `placement` or swipe.
- `data-grid`: only `frozenColumns`, no formulas or resizing.
- `tree`: no lazy branch.
- `select`: no groups.
- `chart`: the readout says "Row 3: sales".
- `layout-basics`: a row only, behind cycle buttons.

**The same trick repeated.** 9 examples use one "refuse this choice" trick. In Tabs it leaves the Billing panel out of reach. `FormExample` appears on 3 pages.

**Shipped features with no live example:**

- blur and backdrop blur
- WebGPU
- scroll snap
- ripple
- `rotateY` and perspective
- `fitText`
- `textShadows`
- justify
- grid auto-fit
- smart guides
- `EmbeddedScreen`
- blend modes
- `smoothScroll` and `cycleAt`
- gesso-sync
- gesso-react
- ColorPicker and ColorPalette, which have no page at all

These interactive pages have snippets only: drag-and-drop, undo, shortcuts, responsive, right-to-left, translating, restyling and inputs-and-outputs.

## Suggested order

1. Fix the facts in section 1. These are small edits with no design decisions.
2. Decide the core message. Then rewrite the home page, what-is-gesso, and the merged why page.
3. Fix the newcomer path: installation, reading order and Next links, one binding style, trim the long pages.
4. Rewrite the examples in the current idiom (`computed`, `Button`, `textStyle`, `Each`/`Show`). Start with the home hero, the counter, Dialog, a new lists example and Toast.
5. Add live examples for the features shipped since 2026-10.
