<script setup lang="ts">
/**
 * The landing page.
 *
 * VitePress renders this instead of its own home layout: `VPContent`
 * falls through to `<component :is="frontmatter.layout" />` when a
 * component is registered under that name, so `layout: home` in
 * `index.md` plus the `home` registration in `theme/index.ts` is the
 * whole mechanism. Registering it that way, rather than `layout: page`
 * with the sections written into markdown, is what turns the sidebar
 * and the outline off and lets a band run the full width of the
 * window.
 *
 * The page is six parts, in the order a sceptical reader asks: what is
 * it (the hero, with the live framework rather than a picture of it),
 * has anyone built anything real with it (the four apps, as
 * screenshots that link to the running apps), why would I want it (four
 * pillars and a short list of what else is in the box), what does the
 * code look like (the counter), is it for my project (two short lists),
 * and how do I start.
 *
 * The screenshots in `public/showcase/` are `brand/showcase/*.png`
 * resized to 1440 px and encoded as WebP; regenerate them from there.
 * The counter's source is the file the test suite asserts on, included
 * by `index.md` and slotted in below through `<Content />`, so the one
 * code sample on the front page cannot drift from the code. Its widest
 * line is about 100 characters, which is why the code runs the full
 * width of the section rather than sharing a row with the result.
 *
 * The prose here is the pitch and stops there. The conformance figures,
 * the framework comparison and the list of what has not been proven
 * live on `/guide/why-gesso` and `/guide/is-gesso-for-you`, which this
 * page links to.
 */
import { defineClientComponent } from 'vitepress';

const apps = [
  {
    name: 'Mockz',
    kind: 'Design tool',
    image: '/showcase/mockz.webp',
    alt: 'Mockz showing its Components page: a Button marked Ready for dev, and a Card with a row picked and its layout open in the inspector',
    href: 'https://design.mockz.app/?repo=kevinpbaker/mockz-sample',
    open: 'Open the sample design',
    source: 'https://github.com/kevinpbaker/mockz',
    text: 'Each screen is Gesso TSX your developers can build from, drawn at phone, tablet and desktop width and redrawn as its file is saved. An agent can paint it over MCP.'
  },
  {
    name: 'Calcwright',
    kind: 'Engineering worksheet',
    image: '/showcase/calcwright.webp',
    alt: 'Calcwright showing a steel beam check with its load, shear and moment diagrams',
    href: 'https://calcwright.app/',
    open: 'Open Calcwright',
    source: 'https://github.com/kevinpbaker/calcwright',
    text: 'Math, text and plots placed anywhere on a page, in the Mathcad style. Type the math with its units, and an engine on its own thread works the sheet out without holding it up.'
  },
  {
    name: 'Tessera',
    kind: 'Spreadsheet',
    image: '/showcase/sheets.webp',
    alt: 'Tessera showing a sales dashboard of formulas, a line chart and a bar chart',
    href: 'https://gesso-sheets.vercel.app/',
    open: 'Open the spreadsheet',
    source: 'https://github.com/kevinpbaker/gesso-sheets',
    text: 'A million cells, formulas that spill, and charts across a workbook. Block the main thread for five seconds and the formula engine finishes recalculating behind the freeze.'
  },
  {
    name: 'gessologic',
    kind: 'Logic simulator',
    image: '/showcase/logic.webp',
    alt: 'gessologic showing an 8-bit CPU wired to ROM, memory and a pixel display, running Pong',
    href: 'https://gesso-logic.vercel.app/',
    open: 'Open the simulator',
    source: 'https://github.com/kevinpbaker/gesso-logic',
    text: 'An 8-bit CPU of 8,559 gates plays Pong at 18 kHz. Rewire it and scrub the waveforms while it runs, and neither the game nor the editor drops a frame.'
  }
] as const;

/**
 * The hero's block button runs a busy loop on this page's thread, so it
 * is client-only: prerendering it in Node would gain nothing.
 */
const HeroBlockButton = defineClientComponent(() => import('./HeroBlockButton.vue'));
</script>

<template>
  <div class="home">
    <section class="hero">
      <div class="hero-copy">
        <p class="eyebrow">
          <svg class="stroke-glyph" viewBox="0 0 64 64" aria-hidden="true">
            <path d="M0 40H16V28H32V16H48V4H64V24H48V36H32V48H16V60H0Z" />
          </svg>
          A TypeScript UI toolkit
        </p>
        <h1>
          Fast apps your AI can drive.
          <span class="h1-second">On the web and the desktop.</span>
        </h1>
        <p class="lede">
          For apps that work hard: editors, dashboards, simulations and tools. Gesso draws the whole interface from a
          worker, so your code can compute all it needs and the app never drops a frame.
        </p>
        <div class="actions">
          <a class="button button-primary" href="/guide/installation">
            Get started
            <svg class="arrow" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3 8h10M9 4l4 4-4 4" />
            </svg>
          </a>
          <a class="button button-quiet" href="#built-on-gesso">See the apps</a>
        </div>
        <p class="hero-command"><span class="prompt">$</span>pnpm create gesso-app my-app</p>
      </div>

      <div class="hero-panel">
        <div class="panel">
          <div class="panel-head">
            <span class="panel-label">One canvas</span>
            <span class="panel-meta"><i class="dot" />render worker</span>
          </div>
          <LiveExample id="homehero" height="340" />
          <div class="panel-foot hero-foot">
            <HeroBlockButton />
            <span>Freeze this page's main thread. The app is drawn in a worker, so it keeps running.</span>
          </div>
        </div>
      </div>
    </section>

    <div id="built-on-gesso" class="band">
      <section class="showcase">
        <div class="section-head">
          <p class="eyebrow">Built on Gesso</p>
          <h2>Four apps you can open now</h2>
          <p class="lede">
            Each is drawn entirely by Gesso, and each was picked because the DOM would struggle with it. Open one, then
            try to make it drop a frame.
          </p>
        </div>
        <div class="grid grid-2">
          <article v-for="app in apps" :key="app.name" class="card app-card">
            <a class="shot" :href="app.href" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true">
              <img :src="app.image" :alt="app.alt" width="1440" height="900" loading="lazy" decoding="async" />
            </a>
            <div class="app-body">
              <div class="app-title">
                <h3>{{ app.name }}</h3>
                <span class="app-kind">{{ app.kind }}</span>
              </div>
              <p>{{ app.text }}</p>
              <div class="card-links">
                <a class="card-link card-link-out" :href="app.href" target="_blank" rel="noopener">{{ app.open }}</a>
                <a class="source-link" :href="app.source" target="_blank" rel="noopener">Source</a>
              </div>
            </div>
          </article>
        </div>
      </section>
    </div>

    <section class="pillars">
      <div class="section-head">
        <p class="eyebrow">Why Gesso</p>
        <h2>What you get for the canvas</h2>
      </div>
      <div class="grid grid-2">
        <article class="card pillar">
          <div class="figure figure-bars" aria-hidden="true">
            <span class="bar-label">Main thread</span>
            <span class="bar bar-main" />
            <span class="bar-value">3,010 ms</span>
            <span class="bar-label">Gesso</span>
            <span class="bar bar-gesso" />
            <span class="bar-value">41 ms</span>
          </div>
          <h3>It never drops a frame</h3>
          <p>
            Layout, paint and input run in a render worker, and your code gets a worker of its own. Block the main
            thread for three seconds: a component there stalls for the whole block, and its Gesso copy's worst gap
            between two ticks is 41 ms.
          </p>
          <a class="card-link" href="/guide/why-gesso">Press the button yourself</a>
        </article>

        <article class="card pillar">
          <div class="figure figure-mono" aria-hidden="true">
            <span>notes_view</span>
            <span>notes_open(id)</span>
            <span>notes_remove(id) <em>asks first</em></span>
            <span>ui_press("Save")</span>
          </div>
          <h3>Your users' AI can drive it</h3>
          <p>
            Every app is an MCP server with nothing more written: your channels become tools, and the screen reads as it
            does to a screen reader. No model, no API key and no AI bill. People connect the AI they already use.
          </p>
          <a class="card-link" href="/guide/built-for-agents">Built for AI agents</a>
        </article>

        <article class="card pillar">
          <div class="figure figure-targets" aria-hidden="true">
            <span>Web</span><em>any static host</em><b class="ok">ships</b> <span>macOS</span><em>WKWebView</em
            ><b class="ok">runs</b> <span>Linux</span><em>WebKitGTK</em><b class="ok">runs</b> <span>Windows</span
            ><em>WebView2</em><b>builds</b>
          </div>
          <h3>One codebase, web and desktop</h3>
          <p>
            Deploy static files to any host, or ship a native window with Electrobun. The window is the system's own
            webview, not a bundled Chromium, and every window shares one state in the main process. Windows builds but
            has not yet been run.
          </p>
          <a class="card-link" href="/structure/gesso-on-electrobun">Gesso on Electrobun</a>
        </article>

        <article class="card pillar">
          <div class="figure figure-mono" aria-hidden="true">
            <span><em>// Orders.tsx, in your React app</em></span>
            <span>const filter = useHostChannel(…)</span>
            <span>&lt;GessoSurface renderWorker={grid}</span>
            <span>&nbsp;&nbsp;channels={[filter]} /&gt;</span>
          </div>
          <h3>Adopt it one panel at a time</h3>
          <p>
            Keep your React app and move in the one panel that struggles, such as the grid at fifty thousand rows.
            <code>gesso-react</code> mounts it as a component, with props passed in and callbacks passed out.
          </p>
          <a class="card-link" href="/structure/embedding">Embedding in a page</a>
        </article>
      </div>

      <div class="extras">
        <h3 class="extras-head">Also in the box</h3>
        <ul class="grid grid-3 extras-grid">
          <li>
            <a href="/structure/collaboration">Editing together</a>
            <p><code>gesso-sync</code> shares a document between people, with presence, an offline copy and undo.</p>
          </li>
          <li>
            <a href="/layout/flex">A real layout engine</a>
            <p>
              Flex and grid with CSS semantics.
              <!-- proof:layout-cases -->280<!-- /proof -->
              generated cases match Chrome's boxes within 0.1 px.
            </p>
          </li>
          <li>
            <a href="/guide/text">Text in every script</a>
            <p>
              <!-- proof:text-paragraphs -->151<!-- /proof -->
              paragraphs in eight scripts break on the same lines as Chrome, with colour emoji and right to left.
            </p>
          </li>
          <li>
            <a href="/components/"
              ><!-- proof:components Words -->Fifty-eight<!-- /proof -->
              components</a
            >
            <p>Inputs, overlays, tables, trees and media, themed, keyboard operable and announced to screen readers.</p>
          </li>
          <li>
            <a href="/guide/testing">Tests without a browser</a>
            <p><code>gesso-testing</code> queries the interface in node, through the tree a screen reader gets.</p>
          </li>
          <li>
            <a href="/guide/workers">A small main thread</a>
            <p>
              The shell stays under a
              <!-- proof:shell-budget-kb -->20<!-- /proof -->
              kB gzipped budget that CI enforces.
            </p>
          </li>
        </ul>
      </div>
    </section>

    <section class="model">
      <div class="model-top">
        <div class="section-head">
          <p class="eyebrow">The model</p>
          <h2>Components run once</h2>
          <p class="lede">
            A state change writes one property on one node. Nothing re-renders, so there is nothing to memoise and no
            dependency array to keep honest. The same function mounts in a worker, on the main thread, or in a vitest
            test with no browser.
          </p>
        </div>
        <div class="panel result-panel">
          <div class="panel-head">
            <span class="panel-label">What the code below draws</span>
          </div>
          <LiveExample id="counter" height="180" />
          <p class="panel-foot">
            The code names no colour. <code>title</code> is a text style from the theme and the button reads the theme
            too, so the counter follows this page's light and dark switch.
          </p>
        </div>
      </div>
      <div class="code-panel vp-doc">
        <Content />
      </div>
    </section>

    <section class="fit">
      <p class="eyebrow">Where it fits</p>
      <div class="fit-grid">
        <div>
          <h3>Reach for Gesso when</h3>
          <ul class="fit-list">
            <li>
              <svg class="stroke-glyph" viewBox="0 0 64 64" aria-hidden="true">
                <path d="M0 40H16V28H32V16H48V4H64V24H48V36H32V48H16V60H0Z" />
              </svg>
              <span>The screen is an application, not a document.</span>
            </li>
            <li>
              <svg class="stroke-glyph" viewBox="0 0 64 64" aria-hidden="true">
                <path d="M0 40H16V28H32V16H48V4H64V24H48V36H32V48H16V60H0Z" />
              </svg>
              <span>Heavy work runs beside the interface and must not block it.</span>
            </li>
            <li>
              <svg class="stroke-glyph" viewBox="0 0 64 64" aria-hidden="true">
                <path d="M0 40H16V28H32V16H48V4H64V24H48V36H32V48H16V60H0Z" />
              </svg>
              <span>A hundred thousand rows have to scroll at sixty frames.</span>
            </li>
          </ul>
        </div>
        <div class="fit-against">
          <h3>Reach for something else when</h3>
          <ul class="fit-list">
            <li>
              <span class="square-glyph" />
              <span>The page is there to be indexed. A canvas gives a crawler nothing to read.</span>
            </li>
            <li>
              <span class="square-glyph" />
              <span>Most of the screen is forms that need autofill and password managers.</span>
            </li>
            <li>
              <span class="square-glyph" />
              <span>Browser extensions, view source or find in page are part of the product.</span>
            </li>
          </ul>
        </div>
      </div>
      <div class="fit-links">
        <a class="card-link" href="/guide/is-gesso-for-you">Is Gesso for your project?</a>
        <a class="card-link" href="/guide/why-gesso">How it compares</a>
      </div>
    </section>

    <section class="start">
      <div class="start-card">
        <svg class="mark" viewBox="0 0 64 64" role="img" aria-label="Gesso">
          <defs>
            <clipPath id="gesso-home-canvas"><rect width="64" height="64" rx="12" /></clipPath>
          </defs>
          <rect width="64" height="64" rx="12" fill="#BE9A6E" />
          <path
            clip-path="url(#gesso-home-canvas)"
            fill="#F7F3EA"
            d="M0 40H16V28H32V16H48V4H64V24H48V36H32V48H16V60H0Z" />
        </svg>
        <h2>A running app in about five minutes</h2>
        <p class="lede">
          The scaffold writes the workers, the shell and the first component. Pick the web or the desktop.
        </p>
        <div class="commands">
          <p class="command">
            <span class="prompt">$</span><span class="command-text">pnpm create gesso-app my-app</span>
            <span class="command-note">web</span>
          </p>
          <p class="command">
            <span class="prompt">$</span
            ><span class="command-text"
              >pnpm create gesso-app my-app <span class="nowrap">--template electrobun</span></span
            >
            <span class="command-note">desktop</span>
          </p>
        </div>
        <div class="actions">
          <a class="button button-primary" href="/guide/installation">
            Get started
            <svg class="arrow" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3 8h10M9 4l4 4-4 4" />
            </svg>
          </a>
          <a class="button button-bare" href="/guide/counter">Your first component</a>
        </div>
      </div>
    </section>

    <footer class="colophon">
      <div class="colophon-grid">
        <div class="colophon-brand">
          <svg class="mark mark-small" viewBox="0 0 64 64" role="img" aria-label="Gesso">
            <defs>
              <clipPath id="gesso-foot-canvas"><rect width="64" height="64" rx="12" /></clipPath>
            </defs>
            <rect width="64" height="64" rx="12" fill="#BE9A6E" />
            <path
              clip-path="url(#gesso-foot-canvas)"
              fill="#F7F3EA"
              d="M0 40H16V28H32V16H48V4H64V24H48V36H32V48H16V60H0Z" />
          </svg>
          <p>The chalk ground brushed onto raw linen so it will take paint.</p>
        </div>
        <div>
          <p class="colophon-head">Learn</p>
          <a href="/guide/what-is-gesso">What Gesso is</a>
          <a href="/guide/installation">Installation</a>
          <a href="/guide/counter">Your first component</a>
        </div>
        <div>
          <p class="colophon-head">Build</p>
          <a href="/layout/flex">Layout</a>
          <a href="/components/">Components</a>
          <a href="/tooling/devtools">Devtools</a>
        </div>
        <div>
          <p class="colophon-head">Decide</p>
          <a href="/guide/why-gesso">How it compares</a>
          <a href="/guide/is-gesso-for-you">Is Gesso for you?</a>
          <a href="/reference/api">API index</a>
        </div>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.home {
  --edge: 60px;
  --measure: 1320px;
  --section-gap: 112px;
  --linen-band: #efe7d7;
  --panel-line: var(--vp-c-divider);
  padding-bottom: 0;
}

.dark .home {
  --linen-band: #1a1d23;
}

.home section {
  max-width: var(--measure);
  margin-inline: auto;
  padding-inline: var(--edge);
  box-sizing: content-box;
}

/* Type */

.eyebrow {
  display: flex;
  gap: 10px;
  align-items: center;
  margin: 0;
  font-size: 12.5px;
  letter-spacing: 0.13em;
  text-transform: uppercase;
  color: var(--gesso-linen-shade);
}

.dark .eyebrow {
  color: var(--gesso-linen);
}

.stroke-glyph {
  flex-shrink: 0;
  width: 15px;
  height: 15px;
  fill: var(--gesso-linen);
}

h1,
h2,
h3 {
  margin: 0;
  font-family: var(--gesso-font-display);
  font-weight: 300;
  letter-spacing: -0.02em;
  color: var(--vp-c-text-1);
  text-wrap: balance;
}

h1 {
  font-size: 76px;
  line-height: 1;
}

.h1-second {
  display: block;
  margin-top: 0.28em;
  font-size: 0.56em;
  line-height: 1.1;
  letter-spacing: -0.01em;
  color: var(--gesso-linen-shade);
}

.dark .h1-second {
  color: var(--gesso-linen);
}

h2 {
  font-size: 50px;
  line-height: 1.08;
}

h3 {
  font-size: 27px;
  line-height: 1.2;
}

.lede {
  margin: 0;
  font-size: 19px;
  line-height: 1.62;
  color: var(--vp-c-text-2);
  text-wrap: pretty;
}

.section-head {
  display: flex;
  flex-direction: column;
  gap: 16px;
  max-width: 660px;
}

code {
  padding: 2px 6px;
  font-family: var(--vp-font-family-mono);
  font-size: 0.86em;
  background: var(--vp-c-bg-alt);
  border-radius: 4px;
}

/* Buttons and commands */

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  align-items: center;
}

.button {
  display: inline-flex;
  gap: 9px;
  align-items: center;
  padding: 14px 26px;
  font-size: 15.5px;
  font-weight: 500;
  border-radius: 8px;
  transition:
    background-color 0.18s,
    border-color 0.18s,
    color 0.18s;
}

.button-primary {
  color: var(--vp-button-brand-text);
  background: var(--vp-button-brand-bg);
}

.button-primary:hover {
  background: var(--vp-button-brand-hover-bg);
}

.button-quiet {
  color: var(--vp-c-text-1);
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-border);
}

.button-quiet:hover {
  border-color: var(--gesso-linen);
}

.button-bare {
  padding-inline: 4px;
  font-weight: 400;
  color: var(--vp-c-text-1);
}

.button-bare:hover {
  color: var(--vp-c-brand-1);
}

.arrow {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: currentcolor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.prompt {
  color: var(--gesso-linen-shade);
  user-select: none;
}

.dark .prompt {
  color: var(--gesso-linen);
}

/* Hero */

.hero {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 72px;
  align-items: center;
  padding-block: 96px var(--section-gap);
}

.hero-copy {
  display: flex;
  flex-direction: column;
  gap: 28px;
}

.hero-copy .lede {
  max-width: 500px;
}

.hero-command {
  display: flex;
  gap: 12px;
  margin: 0;
  font-family: var(--vp-font-family-mono);
  font-size: 13.5px;
  color: var(--vp-c-text-2);
}

.panel {
  overflow: hidden;
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--panel-line);
  border-radius: 16px;
}

.hero-panel .panel {
  box-shadow: 0 24px 48px -28px rgb(22 24 29 / 28%);
}

.panel-head {
  display: flex;
  gap: 16px;
  align-items: center;
  justify-content: space-between;
  padding: 13px 18px;
  border-bottom: 1px solid var(--panel-line);
}

.panel-label {
  font-size: 12.5px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--gesso-linen-shade);
}

.dark .panel-label {
  color: var(--gesso-linen);
}

.panel-meta {
  display: inline-flex;
  gap: 8px;
  align-items: center;
  font-size: 12.5px;
  color: var(--vp-c-text-2);
}

.dot {
  width: 7px;
  height: 7px;
  background: var(--vp-c-brand-1);
  border-radius: 999px;
}

.hero-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
}

.panel-foot {
  margin: 0;
  padding: 13px 18px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--vp-c-text-2);
  border-top: 1px solid var(--panel-line);
}

/* A live example is framed by its own panel here, so it drops the
   border and margin it carries inside a documentation page. */
.panel :deep(.live-example) {
  margin: 0;
  border: 0;
  border-radius: 0;
}

/* Grids. Every grid on the page holds a multiple of its column count
   at every width, so no row ends with a card on its own. */

.grid {
  display: grid;
  gap: 24px;
}

.grid-2 {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.grid-3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.card {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 28px;
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--panel-line);
  border-radius: 14px;
}

.card p {
  flex-grow: 1;
  margin: 0;
  font-size: 15.5px;
  line-height: 1.62;
  color: var(--vp-c-text-2);
}

.card-link {
  display: inline-flex;
  gap: 7px;
  align-items: center;
  font-size: 14.5px;
  font-weight: 500;
  color: var(--vp-c-brand-1);
}

.card-link::after {
  content: '→';
  transition: transform 0.18s;
}

.card-link:hover::after {
  transform: translateX(3px);
}

.card-link-out::after {
  content: '↗';
}

.card-link-out:hover::after {
  transform: translate(2px, -2px);
}

.card-links {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 22px;
  align-items: center;
}

.source-link {
  font-size: 14.5px;
  color: var(--vp-c-text-2);
}

.source-link:hover {
  color: var(--vp-c-brand-1);
}

/* Built on Gesso: a linen band that runs the width of the window */

.band {
  background: var(--linen-band);
  border-block: 1px solid var(--panel-line);
  scroll-margin-top: var(--vp-nav-height, 64px);
}

.showcase {
  display: flex;
  flex-direction: column;
  gap: 48px;
  padding-block: 96px;
}

.app-card {
  gap: 0;
  padding: 0;
  overflow: hidden;
}

.shot {
  display: block;
  aspect-ratio: 16 / 10;
  overflow: hidden;
  background: var(--vp-c-bg-alt);
  border-bottom: 1px solid var(--panel-line);
}

.shot img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: top left;
  transition: transform 0.4s ease;
}

.app-card:hover .shot img {
  transform: scale(1.015);
}

.app-body {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  gap: 14px;
  padding: 24px 28px 28px;
}

.app-title {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  align-items: baseline;
}

.app-kind {
  font-size: 12.5px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--gesso-linen-shade);
}

.dark .app-kind {
  color: var(--gesso-linen);
}

/* Pillars */

.pillars {
  display: flex;
  flex-direction: column;
  gap: 48px;
  padding-block: var(--section-gap);
}

.figure {
  display: flex;
  height: 112px;
  padding: 16px 18px;
  box-sizing: border-box;
  background: var(--vp-c-bg-alt);
  border-radius: 10px;
}

.figure-mono {
  flex-direction: column;
  gap: 6px;
  justify-content: center;
  overflow: hidden;
  font-family: var(--vp-font-family-mono);
  font-size: 13px;
}

.figure-mono span {
  white-space: nowrap;
  color: var(--vp-c-text-1);
}

.figure em,
.figure-mono em {
  font-style: normal;
  color: var(--gesso-linen-shade);
}

.dark .figure em,
.dark .figure-mono em {
  color: var(--gesso-linen);
}

.figure-bars {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 12px 14px;
  align-content: center;
  align-items: center;
  font-size: 13px;
}

.bar-label {
  color: var(--vp-c-text-2);
}

.bar-value {
  font-family: var(--vp-font-family-mono);
  color: var(--vp-c-text-1);
  text-align: right;
}

.bar {
  height: 14px;
  border-radius: 4px;
}

.bar-main {
  width: 100%;
  background: var(--vp-c-border);
}

/* 41 of 3,010 ms is a little over 1 %, drawn a touch wider so it shows. */
.bar-gesso {
  width: 2%;
  min-width: 6px;
  background: var(--vp-c-brand-1);
}

.figure-targets {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 4px 16px;
  align-content: center;
  font-size: 13px;
}

.figure-targets span {
  font-weight: 500;
  color: var(--vp-c-text-1);
}

.figure-targets em {
  overflow: hidden;
  font-family: var(--vp-font-family-mono);
  font-size: 12.5px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.figure-targets b {
  font-weight: 400;
  color: var(--vp-c-text-3);
  text-align: right;
}

.figure-targets b.ok {
  color: var(--vp-c-brand-1);
}

.extras {
  display: flex;
  flex-direction: column;
  gap: 20px;
  margin-top: 8px;
}

.extras-head {
  font-size: 24px;
}

.extras-grid {
  gap: 24px 40px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.extras-grid li {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-block: 22px 4px;
  border-top: 1px solid var(--panel-line);
}

.extras-grid a {
  font-size: 16px;
  font-weight: 600;
  color: var(--vp-c-text-1);
}

.extras-grid a:hover {
  color: var(--vp-c-brand-1);
}

.extras-grid p {
  margin: 0;
  font-size: 14.5px;
  line-height: 1.6;
  color: var(--vp-c-text-2);
}

/* The model */

.model {
  display: flex;
  flex-direction: column;
  gap: 28px;
  padding-bottom: var(--section-gap);
}

.model-top {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 480px);
  gap: 48px;
  align-items: end;
  padding-top: var(--section-gap);
  border-top: 1px solid var(--panel-line);
}

.result-panel :deep(.live-example-host) {
  background: transparent;
}

/* The snippet comes from `index.md` through `<Content />`, so it
   arrives with the site's own code-block markup and is undone from a
   document block into a panel. Its widest line fits from about 1,000 px
   of panel; below that the block scrolls rather than clipping. */
.code-panel :deep(div[class*='language-']) {
  margin: 0;
  border-radius: 14px;
}

.code-panel :deep(div[class*='language-'] pre) {
  padding-block: 24px;
  overflow-x: auto;
}

/* Where it fits */

.fit {
  display: flex;
  flex-direction: column;
  gap: 28px;
  padding-bottom: var(--section-gap);
}

.fit > .eyebrow {
  padding-top: var(--section-gap);
  border-top: 1px solid var(--panel-line);
}

.fit-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 72px;
}

.fit-against {
  padding-left: 72px;
  border-left: 1px solid var(--panel-line);
}

.fit h3 {
  font-size: 32px;
  line-height: 1.15;
}

.fit-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin: 22px 0 0;
  padding: 0;
  list-style: none;
}

.fit-list li {
  display: flex;
  gap: 13px;
  align-items: flex-start;
  font-size: 16px;
  line-height: 1.6;
  color: var(--vp-c-text-2);
}

.fit-list .stroke-glyph,
.square-glyph {
  margin-top: 5px;
}

.square-glyph {
  flex-shrink: 0;
  width: 14px;
  height: 14px;
  box-sizing: border-box;
  border: 1.5px solid var(--vp-c-border);
  border-radius: 3px;
}

.fit-links {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 32px;
  margin-top: 8px;
}

/* Start */

.start {
  padding-bottom: var(--section-gap);
}

.start-card {
  display: flex;
  flex-direction: column;
  gap: 24px;
  align-items: center;
  padding: 72px 60px;
  text-align: center;
  background: var(--linen-band);
  border-radius: 18px;
}

.start-card .lede {
  max-width: 540px;
}

.mark {
  width: 34px;
  height: 34px;
}

.commands {
  display: flex;
  flex-direction: column;
  gap: 10px;
  align-items: stretch;
}

.command {
  display: flex;
  gap: 14px;
  align-items: center;
  margin: 0;
  padding: 12px 18px;
  font-family: var(--vp-font-family-mono);
  font-size: 14px;
  color: var(--vp-c-text-1);
  text-align: left;
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-border);
  border-radius: 9px;
}

.nowrap {
  white-space: nowrap;
}

.command-note {
  margin-left: auto;
  padding-left: 24px;
  font-family: var(--vp-font-family-base);
  font-size: 12px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--vp-c-text-3);
}

/* Colophon */

.colophon {
  padding-block: 48px 64px;
  padding-inline: var(--edge);
  border-top: 1px solid var(--panel-line);
}

.colophon-grid {
  display: grid;
  grid-template-columns: 1.4fr repeat(3, 1fr);
  gap: 40px;
  max-width: var(--measure);
  margin-inline: auto;
}

.colophon-brand {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.colophon-brand p {
  max-width: 260px;
  margin: 0;
  font-size: 13.5px;
  line-height: 1.6;
  color: var(--vp-c-text-3);
}

.mark-small {
  width: 22px;
  height: 22px;
}

.colophon-grid div a {
  display: block;
  margin-top: 11px;
  font-size: 14px;
  color: var(--vp-c-text-2);
}

.colophon-grid div a:hover {
  color: var(--vp-c-brand-1);
}

.colophon-head {
  margin: 0;
  font-size: 12px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--gesso-linen-shade);
}

.dark .colophon-head {
  color: var(--gesso-linen);
}

/* Narrower windows */

@media (width <= 1180px) {
  .home {
    --edge: 40px;
    --section-gap: 96px;
  }

  h1 {
    font-size: 60px;
  }

  h2 {
    font-size: 42px;
  }

  .hero {
    gap: 48px;
  }

  .grid-3 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .model-top {
    grid-template-columns: minmax(0, 1fr) minmax(0, 420px);
  }
}

@media (width <= 900px) {
  .home {
    --edge: 24px;
    --section-gap: 72px;
  }

  h1 {
    font-size: 48px;
  }

  h2 {
    font-size: 34px;
  }

  h3 {
    font-size: 25px;
  }

  .fit h3 {
    font-size: 27px;
  }

  .lede {
    font-size: 17px;
  }

  .hero,
  .model-top,
  .fit-grid,
  .grid-2,
  .grid-3 {
    grid-template-columns: minmax(0, 1fr);
  }

  .hero {
    padding-top: 48px;
  }

  .showcase {
    gap: 36px;
    padding-block: 72px;
  }

  .pillars {
    gap: 36px;
  }

  .card {
    padding: 24px;
  }

  .app-body {
    padding: 20px 24px 24px;
  }

  .model-top {
    gap: 32px;
  }

  .fit-grid {
    gap: 32px;
  }

  .fit-against {
    padding-top: 32px;
    padding-left: 0;
    border-top: 1px solid var(--panel-line);
    border-left: 0;
  }

  .start-card {
    padding: 48px 20px;
  }

  .commands {
    align-self: stretch;
  }

  /* A command wraps at its spaces rather than scrolling, and its
     label moves above it. */
  .command {
    flex-wrap: wrap;
    gap: 6px 12px;
    align-items: baseline;
    font-size: 13px;
  }

  .command-text {
    flex: 1;
    min-width: 0;
  }

  .command-note {
    order: -1;
    width: 100%;
    margin-left: 0;
    padding-left: 0;
    font-size: 11px;
  }

  .code-panel :deep(div[class*='language-'] code) {
    font-size: 12.5px;
  }

  .actions .button {
    flex-grow: 1;
    justify-content: center;
  }

  .colophon-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 32px;
  }
}
</style>
