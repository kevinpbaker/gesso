---
description: 'Decide whether Gesso fits your project: what has been measured, how it compares, and the projects that should use something else.'
---

# Why Gesso

Choose Gesso when your interface has work to do while it draws. Your application's work runs on a thread the interface is not on, so a parse or a sort of a hundred thousand rows never takes a frame from the person using it, and the same channels that feed the screen are offered to AI agents as tools. This page gives the proof: what is measured, how Gesso compares, and the projects that should use something else.

[What Gesso is](/guide/what-is-gesso) describes the design, and [Workers](/guide/workers#what-the-split-buys) runs the thread measurement live on the page: block the main thread for three seconds, and the worker's copy of a component keeps its 40 ms tick. An agent's command reaches the same handler that a click does, as [Built for AI agents](/guide/built-for-agents) shows.

## What is measured

Every figure here comes from a script in the repository, and the script is the claim.

| Claim                                               | Figure                                                                                                                                                                                                       | Produced by                                                                                               |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Application work cannot stall the interface         | the worker's copy holds its 40 ms tick through a 3,000 ms block                                                                                                                                              | the demo on [Workers](/guide/workers#what-the-split-buys), which draws each canvas's longest frame        |
| Flex, grid, text and positioning agree with Chrome  | <!-- proof:layout-cases -->280<!-- /proof --> generated cases within 0.1 px, <!-- proof:layout-pinned words -->one<!-- /proof --> divergence pinned by name                                                  | `pnpm fixtures:layout` renders the cases in headless Chrome; `LayoutEngine.conformance.spec` asserts them |
| Text breaks where Chrome breaks                     | <!-- proof:text-paragraphs -->176<!-- /proof --> paragraphs in seven faces, <!-- proof:text-agreeing -->168<!-- /proof --> agreeing line for line, <!-- proof:text-pinned -->8<!-- /proof --> pinned by name | `pnpm fixtures:text` renders them in headless Chrome; `ParagraphLayout.conformance.spec` replays them     |
| The two renderers draw the same pixels              | at most <!-- proof:parity-max-percent -->0.08<!-- /proof -->% of pixels differ per route                                                                                                                     | `pnpm parity:webgpu`                                                                                      |
| Every route paints what it painted                  | pixel diff against a committed baseline per route                                                                                                                                                            | `pnpm screenshots`                                                                                        |
| What a screen reader is given is what the tree says | Chrome's computed accessibility tree per route, in a committed report, with every control named and the Tab order walked; VoiceOver and NVDA have not been run                                               | `pnpm check:a11y`                                                                                         |
| Every control works from the keyboard               | a form of every control tabbed through from nothing, each operated by its keys                                                                                                                               | `Keyboard.spec.ts` in `gesso-components`                                                                  |
| An agent goes through the paths a person does       | a channel command reaches the handler a click does; a screen press is the mirror's click, refused by a disabled control                                                                                      | the specs beside `gesso-framework/agent`, over real ports and a real runtime                              |
| It stays this way                                   | more than <!-- proof:tests -->10,900<!-- /proof --> tests in more than <!-- proof:test-files -->800<!-- /proof --> files, and the public surface as committed reports                                        | `pnpm test:run`, `pnpm api:check`                                                                         |

The toolkit has <!-- proof:components Words -->Sixty-one<!-- /proof --> components, each themed, operable from the keyboard and announced to assistive technology.

## How it compares

| Axis                              | Gesso                                                                                                  | React or Solid (DOM)                                            | Flutter Web                                                                   |
| --------------------------------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Where application work runs       | its own worker, by design                                                                              | the main thread, unless you move it and post the results back   | the main thread, in Dart compiled to JS or Wasm                               |
| Input while the app is busy       | unaffected                                                                                             | delayed by however long the work takes                          | delayed, likewise                                                             |
| What a state change costs         | one property on one node                                                                               | React re-renders and diffs; Solid runs one signal's subscribers | widgets rebuild and the element tree is diffed                                |
| Text                              | its own line breaking, checked against Chrome in six scripts and emoji; hyphenation in eight languages | the browser's, complete                                         | its own engine, with the same class of gaps                                   |
| Accessibility                     | a semantics tree mirrored into an off-screen DOM; no screen reader run against it yet                  | the DOM itself                                                  | a semantics tree mirrored into DOM, off until a person or the app turns it on |
| AI agents                         | channels are MCP tools; the screen is offered by its semantics tree; WebMCP in the browser             | nothing built in; agents read and click the DOM                 | nothing built in                                                              |
| Indexing, view source, extensions | none                                                                                                   | complete                                                        | none                                                                          |
| Ecosystem                         | one component library and one theme system, young                                                      | the largest there is                                            | large, in Dart                                                                |

Flutter Web is the nearest neighbour: it also draws to a canvas and mirrors a semantics tree. Its WebAssembly build can [rasterize in a worker](https://docs.flutter.dev/platform-integration/web/wasm) on a cross-origin isolated page, but it builds and lays out widgets on the main thread, because [Dart has no isolates on the web](https://docs.flutter.dev/perf/isolates#web-platforms-and-compute). Gesso builds, lays out and paints in a worker, needs no special headers, and is TypeScript.

## Who it is for

Gesso is for an interface that has work to do while it draws:

- **Editors and simulations**, where the work is the point and the frames must not feel it. [Mockz](https://design.mockz.app) is a design tool, [Calcwright](https://calcwright.app) an engineering worksheet, and [gessologic](https://gesso-logic.vercel.app/) a logic simulator whose CPU plays Pong while you rewire it.
- **Dashboards and consoles over live data**, which index tens of events a second while the list scrolls.
- **Desktop-class tools in a webview**, where the application is the whole window. See [desktop windows](/structure/desktop-windows).

## Who it is not for

Read the right-hand columns of the comparison as the price. A canvas has nothing for a crawler, the browser's selection, `view source` or an extension to read, and it shows nothing without JavaScript.

| If your project is                         | Use                                    | Because                                                                   |
| ------------------------------------------ | -------------------------------------- | ------------------------------------------------------------------------- |
| A content site, a blog, documentation      | Astro, Next.js, or plain HTML          | Its value is being indexed, and the DOM is what crawlers and readers read |
| A product that is mostly forms             | React, Solid, Svelte or Vue on the DOM | Every field is native; Gesso's DOM islands are for a few                  |
| One codebase for mobile and web            | Flutter                                | Gesso runs in a browser or a webview; it has no mobile runtime            |
| A screen that must work without JavaScript | Server-rendered HTML                   | A canvas is script or nothing                                             |
| A mostly still screen with light use       | the DOM                                | The shared thread was never the problem                                   |

A sign-in or a payment step inside an application is fine: its fields can be [DOM islands](/guide/dom-islands), real `<input>` elements that a password manager fills. Each island is main-thread DOM, [a frame or two behind the canvas](/guide/island-motion) while it scrolls, and islands are checked in Chrome only so far.

## Before you build on it

Chrome has the most evidence: the layout, text and screenshot checks above run in it. Firefox and Safari are checked by hand with `pnpm check:browsers`. No one has run a screen reader against a Gesso app yet. On the desktop, apps run on macOS (WKWebView) and Linux (WebKitGTK), and on Windows (WebView2) only the project template has run, in CI; [Gesso on Electrobun](/structure/gesso-on-electrobun) has the details.

## Next

[Installation](/guide/installation) gets a project running, and [your first component](/guide/counter) comes after it.
