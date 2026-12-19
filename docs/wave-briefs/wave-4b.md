# Wave 4b brief: the Components pages

The parent session starts three sessions from this brief. They share the
checkout (`use_worktree: false`), and each owns a disjoint set of pages.

| Session             | Sidebar groups in Components                      | Pages |
| ------------------- | ------------------------------------------------- | ----- |
| `docs-components-a` | Components (Overview, Restyling), Actions, Inputs | 25    |
| `docs-components-b` | Data, Navigation, Overlays                        | 16    |
| `docs-components-c` | Layout, Media, Feedback                           | 19    |

## Background for every session

Gesso (/Users/kevin/Projects/personal/gesso) is a TypeScript UI toolkit
that draws the whole interface into one canvas from a render worker. Its
docs are a VitePress site in `apps/docs`, with live examples in
`apps/docs/src/examples`. The bar is `docs/docs-standard.md` (a page
passes at 9 of 10). The shared sample data is in
`apps/docs/src/examples/sample/` (Juniper Ceramics, a pottery shop).
`docs/docs-scoreboard.md` holds each page's score, missed criteria and
most valuable fix. Wave 4a rewrote the Guide: its examples (for example
`OrdersExample.tsx`, `ClassBookingExample.tsx`) are models of the
current idioms. Two other sessions share this checkout and own the other
Components pages.

## The brief for each session

Rewrite your Components pages so that each one scores 9 or 10 on the
rubric in `docs/docs-standard.md`.

**Read first:** the standard, all of it, including the component page
order; your pages' rows in `docs/docs-scoreboard.md`;
`apps/docs/src/examples/sample/index.ts`; and one wave 4a example.

**The job:**

- Fix every missed criterion, worst page first. The common misses are
  old idioms (`.pipe`, `HOVER_*`, `fontSize`, `Inputs<{}>`), length over
  900 words, debug or meta text in the canvas, toy data, and no `## Next`.
- Follow the component page order: what it is, a live example of the
  common use, the variants live, the props that matter, behaviour
  (keyboard, focus, screen reader, small width), and when to use
  another component.
- Check every prop name, default and behaviour claim against the
  component's source in `packages/components/src`. An inaccuracy caps a
  page at 5.
- Rewrite examples to the current idioms and sample data, and update
  their specs.

**File rules:**

- Touch only your pages and the examples and specs that only your pages
  use. Grep `apps/docs` for an example's id and file name before you
  change it; if a page outside your list uses it, make a new example.
- Do not edit `apps/docs/.vitepress/**`, `ExampleRoot.tsx`,
  `brandTheme.ts`, `still.ts`, `interaction.ts`, `sample/**`,
  `exampleWorker.ts`, `wholeFrames.baseline.json`, `scripts/**`,
  `packages/**` or `docs/*.md`. A new page needs a sidebar entry: name
  it in your report instead. If `wholeFrames.spec.ts` fails only because
  of your examples, name the entries in your report.
- Commit nothing, switch no branch, do not stash. No subagents, no forks.

**Checks.** Never run `pnpm`. From the repo root: `node
scripts/check-docs.ts`, `node scripts/proof-figures.ts --check
--no-suite`, `node_modules/.bin/tsc -p apps/docs --noEmit`,
`node_modules/.bin/vitest run` on your specs, and
`node_modules/.bin/oxfmt --check` on your files. A failure in another
session's file is not yours: name it.

**Done:** every page meets the standard by your honest scoring and all
checks pass. Report in under 250 words: each page with its old and new
score and what changed, examples created or retired, sidebar entries
needed, and baseline entries to refresh.

## After the wave (parent session)

Refresh the whole-frames baseline, add any sidebar entries, rescore the
60 pages cold with two Sonnet reviewers, fix what they find, update the
scoreboard, and commit the docs only.
