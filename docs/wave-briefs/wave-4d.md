# Wave 4d brief: Structure, Access, Rendering and Tooling

The parent session starts three sessions from this brief. They share the
checkout (`use_worktree: false`), and each owns a disjoint set of pages.

| Session               | Pages                                                                              | Count |
| --------------------- | ---------------------------------------------------------------------------------- | ----- |
| `docs-structure-a`    | routing, channels (both), embedding, shell services, undo, persistence             | 7     |
| `docs-structure-b`    | collaboration, errors and the overlay, desktop windows, Electrobun, agents and MCP | 5     |
| `docs-access-tooling` | `access/*.md`, `rendering/*.md`, `tooling/*.md`                                    | 14    |

## Background for every session

Gesso (/Users/kevin/Projects/personal/gesso) is a TypeScript UI toolkit
that draws the whole interface into one canvas from a render worker. Its
docs are a VitePress site in `apps/docs`, with live examples in
`apps/docs/src/examples`. The bar is `docs/docs-standard.md` (a page
passes at 9 of 10). The shared sample data is in
`apps/docs/src/examples/sample/` (Juniper Ceramics, a pottery shop).
`docs/docs-scoreboard.md` holds each page's score, missed criteria and
most valuable fix. Waves 4a to 4c rewrote the Guide, the Components, Layout,
Interaction, Appearance and Media pages: their examples (for example `OrdersExample.tsx`,
`ClassBookingExample.tsx`, `DataTableExample.tsx`) are models of the
current idioms. Two other sessions share this checkout and own the other
pages of this wave.

## The brief for each session

Rewrite your pages so that each one scores 9 or 10 on the rubric in
`docs/docs-standard.md`. They are Topic pages: one capability, explained
completely enough to use it, in at most 1,200 words of prose.

**Read first:** the standard, all of it, including the Topic page
template; your pages' rows in `docs/docs-scoreboard.md`;
`apps/docs/src/examples/sample/index.ts`; and one wave 4a or 4b example.

**The job:**

- Fix every missed criterion, worst page first. The common misses here
  are old idioms in examples and snippets (`.pipe`, `derive`, `HOVER_*`,
  `fontSize`, raw colours), length over 1,200 words, toy or abstract
  data (boxes, "Item 1"), no live example for the page's point, walls of
  prose that need headings, tables or lists, and no `## Next`.
- One page, one job. Material that belongs to another page becomes a
  link to it; material with no page yet goes in your report, not in a
  bloated section.
- Check every API name, default and behaviour claim against the source
  in `packages/**/src`. An inaccuracy caps a page at 5.
- Rewrite examples to the current idioms and sample data, and update
  their specs. An example should look like a piece of a real app.

**File rules:**

- Touch only your pages and the examples and specs that only your pages
  use. Grep `apps/docs` for an example's id and file name before you
  change it; if a page outside your list uses it, make a new example.
- Do not edit `apps/docs/.vitepress/**`, `ExampleRoot.tsx`,
  `brandTheme.ts`, `still.ts`, `interaction.ts`, `sample/**`,
  `exampleWorker.ts`, `wholeFrames.baseline.json`, `scripts/**`,
  `packages/**`, `README.md` or `docs/*.md`. A new page needs a sidebar
  entry: name it in your report instead. If `wholeFrames.spec.ts` fails
  only because of your examples, name the entries in your report.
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
needed, baseline entries to refresh, and any library bug you found.

## After the wave (parent session)

Refresh the whole-frames baseline, add any sidebar entries, rescore the
pages cold with two Sonnet reviewers, fix what they find, update the
scoreboard, and commit the docs only.
