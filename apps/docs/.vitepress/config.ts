import { defaultClientConditions } from 'vite';
import { defineConfig, type DefaultTheme } from 'vitepress';

import { llmsFiles } from './llms';

/**
 * The sidebars, one per tab in the nav, so a reader sees the part of the
 * site they are in rather than all of it. Learn opens on the pages
 * a newcomer needs and keeps every topic below them collapsed; a
 * collapsed group opens itself when the page being read is in it.
 *
 * Named so the llms.txt plugin can walk it in the same order a reader
 * does (`llmsSidebar` below).
 */
const sidebar: Record<'learn' | 'components' | 'recipes' | 'reference', DefaultTheme.SidebarItem[]> = {
  learn: [
    {
      text: 'Start here',
      collapsed: false,
      items: [
        { text: 'What Gesso is', link: '/guide/what-is-gesso' },
        { text: 'Installation', link: '/guide/installation' },
        { text: 'Your first component', link: '/guide/counter' },
        { text: 'Components run once', link: '/guide/components-run-once' },
        { text: 'Cells and bindings', link: '/guide/cells-and-bindings' },
        { text: 'Lists and conditionals', link: '/guide/lists-and-conditionals' },
        { text: 'Layout basics', link: '/guide/layout-basics' },
        { text: 'Build a whole app', link: '/guide/tutorial' },
        { text: 'Gesso for React developers', link: '/guide/from-react' },
        { text: 'Troubleshooting', link: '/guide/troubleshooting' }
      ]
    },
    {
      text: 'Essentials',
      collapsed: true,
      items: [
        { text: 'Inputs and outputs', link: '/guide/inputs-and-outputs' },
        { text: 'Text', link: '/guide/text' },
        { text: 'Text in another language', link: '/guide/text-language' },
        { text: 'Hyphenation', link: '/guide/hyphenation' },
        { text: 'Rich text', link: '/guide/rich-text' },
        { text: 'Using components', link: '/guide/using-components' },
        { text: 'Forms', link: '/guide/forms' },
        { text: 'State and services', link: '/guide/state-and-services' },
        { text: 'The component context', link: '/guide/component-context' },
        { text: 'Cells at scale', link: '/guide/cells-at-scale' },
        { text: 'State for prototypes', link: '/guide/prototype-state' },
        { text: 'Light and dark', link: '/guide/appearance' },
        { text: 'Translating', link: '/guide/translating' },
        { text: 'Workers', link: '/guide/workers' },
        { text: 'DOM islands', link: '/guide/dom-islands' },
        { text: 'When an island moves', link: '/guide/island-motion' },
        { text: 'Testing', link: '/guide/testing' },
        { text: 'Testing in a browser', link: '/guide/browser-tests' }
      ]
    },
    {
      text: 'Layout',
      collapsed: true,
      items: [
        { text: 'Flex in full', link: '/layout/flex' },
        { text: 'Grid', link: '/layout/grid' },
        { text: 'Custom layouts', link: '/layout/custom-layouts' },
        { text: 'Layouts that change', link: '/layout/responsive' },
        { text: 'Insets', link: '/layout/insets' },
        { text: 'Right to left', link: '/layout/right-to-left' },
        { text: 'Overflow and scrolling', link: '/layout/overflow-and-scrolling' },
        { text: 'The wheel and touch', link: '/layout/scroll-input' },
        { text: 'Keeping your place', link: '/layout/keeping-place' },
        { text: 'Scrolling on the page', link: '/layout/page-scroll' },
        { text: 'Sticky positioning', link: '/layout/sticky' },
        { text: 'Positioning a box', link: '/layout/positioning' },
        { text: 'Overlays and anchored placement', link: '/layout/positioning-and-overlays' },
        { text: 'Virtualization', link: '/layout/virtualization' },
        { text: 'Asking the engine why', link: '/layout/explain' }
      ]
    },
    {
      text: 'Interaction',
      collapsed: true,
      items: [
        { text: 'Pointer and keyboard', link: '/interaction/pointer-and-keyboard' },
        { text: 'Touch and gestures', link: '/interaction/touch-and-gestures' },
        { text: 'Drag and drop', link: '/interaction/drag-and-drop' },
        { text: 'Canvas editing', link: '/interaction/canvas-editing' },
        { text: 'Shortcuts', link: '/interaction/shortcuts' },
        { text: 'Focus and traps', link: '/interaction/focus-and-traps' },
        { text: 'Text editing and IME', link: '/interaction/text-editing-and-ime' },
        { text: 'Building an editor', link: '/interaction/building-an-editor' },
        { text: 'Selection', link: '/interaction/selection' },
        { text: 'Find', link: '/interaction/find' },
        { text: 'Modifiers', link: '/interaction/modifiers' },
        { text: 'Writing a modifier', link: '/interaction/writing-a-modifier' }
      ]
    },
    {
      text: 'Appearance',
      collapsed: true,
      items: [
        { text: 'Themes and the environment', link: '/appearance/themes-and-the-environment' },
        { text: 'The type scale', link: '/appearance/typography' },
        { text: 'Fonts', link: '/appearance/fonts' },
        { text: 'Motion', link: '/appearance/motion' },
        { text: 'Enter and exit', link: '/appearance/enter-and-exit' },
        { text: 'Shared elements', link: '/appearance/shared-elements' }
      ]
    },
    {
      text: 'Media',
      collapsed: true,
      items: [
        { text: 'Images and the resolver', link: '/media/images-and-the-resolver' },
        { text: 'Icons', link: '/media/icons' },
        { text: 'Video on a canvas', link: '/media/video' },
        { text: 'Pictures on a picture worker', link: '/media/pictures' }
      ]
    },
    {
      text: 'Structure',
      collapsed: true,
      items: [
        { text: 'Routing', link: '/structure/routing' },
        { text: 'Screens on demand', link: '/structure/screens-on-demand' },
        { text: 'Channels and the barrier', link: '/structure/channels-and-the-barrier' },
        { text: 'Channels from another process', link: '/structure/channels-from-another-process' },
        { text: 'Embedding in a page', link: '/structure/embedding' },
        { text: 'Shell services', link: '/structure/shell-services' },
        { text: 'Undo and redo', link: '/structure/undo' },
        { text: 'Remembering state', link: '/structure/persistence' },
        { text: 'Editing together', link: '/structure/collaboration' },
        { text: 'Errors and the overlay', link: '/structure/errors-and-the-overlay' },
        { text: 'Error boundaries', link: '/structure/error-boundaries' },
        { text: 'Desktop windows', link: '/structure/desktop-windows' },
        { text: 'The platform in a desktop window', link: '/structure/desktop-platform' },
        { text: 'Gesso on Electrobun', link: '/structure/gesso-on-electrobun' },
        { text: 'Agents and MCP', link: '/structure/agents-and-mcp' },
        { text: 'Agents on the screen', link: '/structure/agents-on-the-screen' },
        { text: 'Agents designing with your components', link: '/structure/agents-designing' },
        { text: 'Agents in a desktop app', link: '/structure/agents-on-the-desktop' },
        { text: 'Serving agents', link: '/structure/agents-serving' }
      ]
    },
    {
      text: 'Access',
      collapsed: true,
      items: [
        { text: 'Semantics', link: '/access/semantics' },
        { text: 'The mirror', link: '/access/the-mirror' },
        { text: 'Keyboard operability', link: '/access/keyboard' },
        { text: "The browser's text size", link: '/access/text-size' }
      ]
    },
    {
      text: 'Rendering',
      collapsed: true,
      items: [
        { text: 'Canvas2D and WebGPU', link: '/rendering/canvas2d-and-webgpu' },
        { text: 'Painting your own content', link: '/rendering/painting' },
        { text: 'Exporting an SVG file', link: '/rendering/export-svg' },
        { text: 'Printing and PDF files', link: '/rendering/printing' }
      ]
    },
    {
      text: 'About Gesso',
      collapsed: true,
      items: [
        { text: 'Why Gesso', link: '/guide/why-gesso' },
        { text: 'Built for AI agents', link: '/guide/built-for-agents' },
        { text: 'Upgrading to 0.14', link: '/guide/upgrading-to-0-14' },
        { text: 'Upgrading to 0.13', link: '/guide/upgrading-to-0-13' }
      ]
    }
  ],
  components: [
    {
      text: 'Components',
      items: [
        { text: 'Overview', link: '/components/' },
        { text: 'Restyling the controls', link: '/components/restyling' }
      ]
    },
    {
      text: 'Actions',
      collapsed: true,
      items: [
        { text: 'Button', link: '/components/button' },
        { text: 'Link', link: '/components/link' },
        { text: 'Chip', link: '/components/chip' },
        { text: 'Toolbar', link: '/components/toolbar' },
        { text: 'Menu', link: '/components/menu' },
        { text: 'MenuBar', link: '/components/menu-bar' },
        { text: 'ContextMenus', link: '/components/context-menus' },
        { text: 'CommandPalette', link: '/components/command-palette' },
        { text: 'ShortcutSheet and KeyCap', link: '/components/shortcut-sheet' },
        { text: 'FindBar', link: '/components/find-bar' }
      ]
    },
    {
      text: 'Inputs',
      collapsed: true,
      items: [
        { text: 'Checkbox', link: '/components/checkbox' },
        { text: 'Switch', link: '/components/switch' },
        { text: 'RadioGroup', link: '/components/radio-group' },
        { text: 'SegmentedControl', link: '/components/segmented-control' },
        { text: 'TextInput and TextArea', link: '/components/text-input' },
        { text: 'Working with the caret', link: '/components/text-input-caret' },
        { text: 'RichTextEditor', link: '/components/rich-text-editor' },
        { text: 'Mentions, tags and slash commands', link: '/components/rich-text-completions' },
        { text: 'Markdown in the editor', link: '/components/rich-text-markdown' },
        { text: 'RichTextView', link: '/components/rich-text-view' },
        { text: 'CodeEditor', link: '/components/code-editor' },
        { text: 'Slider', link: '/components/slider' },
        { text: 'RangeSlider', link: '/components/range-slider' },
        { text: 'NumberInput', link: '/components/number-input' },
        { text: 'Select', link: '/components/select' },
        { text: 'Type-ahead in a select', link: '/components/select-type-ahead' },
        { text: 'Combobox', link: '/components/combobox' },
        { text: 'DatePicker', link: '/components/date-picker' },
        { text: 'Property inspector', link: '/components/inspector' }
      ]
    },
    {
      text: 'Data',
      collapsed: true,
      items: [
        { text: 'DataTable', link: '/components/data-table' },
        { text: 'DataGrid', link: '/components/data-grid' },
        { text: 'Tree', link: '/components/tree' },
        { text: 'LazyList', link: '/components/lazy-list' },
        { text: 'Chart', link: '/components/chart' }
      ]
    },
    {
      text: 'Navigation',
      collapsed: true,
      items: [
        { text: 'Tabs', link: '/components/tabs' },
        { text: 'TabBar', link: '/components/tab-bar' },
        { text: 'Breadcrumb', link: '/components/breadcrumb' },
        { text: 'NavigationRail', link: '/components/navigation-rail' },
        { text: 'Pagination', link: '/components/pagination' }
      ]
    },
    {
      text: 'Overlays',
      collapsed: true,
      items: [
        { text: 'Dialog', link: '/components/dialog' },
        { text: 'Drawer', link: '/components/drawer' },
        { text: 'Popover', link: '/components/popover' },
        { text: 'Tooltip', link: '/components/tooltip' },
        { text: 'Toast', link: '/components/toast' },
        { text: 'Tour', link: '/components/tour' }
      ]
    },
    {
      text: 'Layout',
      collapsed: true,
      items: [
        { text: 'Card', link: '/components/card' },
        { text: 'Divider', link: '/components/divider' },
        { text: 'Accordion', link: '/components/accordion' },
        { text: 'SplitPane', link: '/components/split-pane' },
        { text: 'PanelGroup', link: '/components/panel-group' },
        { text: 'DockLayout', link: '/components/dock-layout' },
        { text: 'ScrollArea', link: '/components/scroll-area' },
        { text: 'Viewport', link: '/components/viewport' },
        { text: 'StatusBar', link: '/components/status-bar' }
      ]
    },
    {
      text: 'Media',
      collapsed: true,
      items: [
        { text: 'Image', link: '/components/image' },
        { text: 'Avatar', link: '/components/avatar' },
        { text: 'Video', link: '/components/video' },
        { text: 'VideoPlayer', link: '/components/video-player' },
        { text: 'Icon', link: '/components/icon' }
      ]
    },
    {
      text: 'Feedback',
      collapsed: true,
      items: [
        { text: 'Alert', link: '/components/alert' },
        { text: 'Badge', link: '/components/badge' },
        { text: 'Spinner', link: '/components/spinner' },
        { text: 'ProgressBar', link: '/components/progress-bar' },
        { text: 'Meter', link: '/components/meter' },
        { text: 'Skeleton', link: '/components/skeleton' }
      ]
    }
  ],
  recipes: [
    {
      text: 'Recipes',
      items: [
        { text: 'A settings page', link: '/recipes/settings-page' },
        { text: 'A dialog flow', link: '/recipes/dialog-flow' },
        { text: 'An appearance setting', link: '/recipes/appearance-setting' },
        { text: 'Loading, failing, and saving', link: '/recipes/loading-and-saving' },
        { text: 'Signing in', link: '/recipes/signing-in' },
        { text: 'Staying signed in', link: '/recipes/staying-signed-in' },
        { text: 'A table over 100,000 rows', link: '/recipes/large-table' },
        { text: 'A grid over rows on a server', link: '/recipes/server-rows' },
        { text: 'Rows in groups', link: '/recipes/grouped-rows' },
        { text: 'A virtualized feed', link: '/recipes/virtualized-feed' }
      ]
    }
  ],
  reference: [
    {
      text: 'Reference',
      items: [
        { text: 'API index', link: '/reference/api' },
        { text: 'Properties', link: '/reference/properties' },
        { text: 'The render-worker protocol', link: '/reference/render-worker-protocol' }
      ]
    },
    {
      text: 'Tooling',
      items: [
        { text: 'Devtools', link: '/tooling/devtools' },
        { text: 'Inspecting a node', link: '/tooling/inspecting-a-node' },
        { text: 'Frames and phases', link: '/tooling/frames-and-phases' },
        { text: 'The action log', link: '/tooling/the-action-log' },
        { text: 'The devtools panel', link: '/tooling/the-devtools-panel' },
        { text: 'The Vite plugin', link: '/tooling/vite-plugin' },
        { text: 'Hot module replacement', link: '/tooling/hot-module-replacement' },
        { text: 'Reporting errors', link: '/tooling/reporting-errors' },
        { text: 'create-gesso-app', link: '/tooling/create-gesso-app' }
      ]
    }
  ]
};

/** The folders whose pages show the Learn sidebar, and the nav's Learn tab lights up on. */
const LEARN_FOLDERS = ['guide', 'layout', 'interaction', 'appearance', 'media', 'structure', 'access', 'rendering'];

/** Each folder's sidebar, as VitePress picks one by the page's path. */
const sidebarByFolder: DefaultTheme.SidebarMulti = {
  ...Object.fromEntries(LEARN_FOLDERS.map(folder => [`/${folder}/`, sidebar.learn])),
  '/components/': sidebar.components,
  '/recipes/': sidebar.recipes,
  '/reference/': sidebar.reference,
  '/tooling/': sidebar.reference
};

/** Learn's groups that were the Guide, and stay one section in the llms files. */
const GUIDE_GROUPS = new Set(['Start here', 'Essentials', 'About Gesso']);

/**
 * Every page in one list for the llms.txt plugin, its sections named as
 * they were before the site had a sidebar per tab, so the section files
 * keep their names: `llms-guide.txt` holds the Guide's three groups, and
 * `llms-components-1.txt` every component, whatever group it sits in.
 */
export const llmsSidebar: DefaultTheme.SidebarItem[] = [
  { text: 'Guide', items: sidebar.learn.filter(group => GUIDE_GROUPS.has(group.text!)).flatMap(group => group.items!) },
  ...sidebar.learn.filter(group => !GUIDE_GROUPS.has(group.text!)),
  { text: 'Components', items: sidebar.components.flatMap(group => group.items!) },
  ...sidebar.recipes,
  ...sidebar.reference
];

/**
 * The documentation site.
 *
 * Prose is HTML, not canvas. A Gesso page is drawn into a canvas, which
 * means the browser's own find, text selection, and indexing have
 * nothing to read. F2 and F6b give a Gesso *application* its own
 * answers to those, but a docs site should not need them. So the site
 * is ordinary markdown, and Gesso appears in it the way it appears in
 * anybody's application: as a canvas with a render worker behind it,
 * mounted by `<LiveExample>`.
 *
 * VitePress rather than the alternatives because it is Vite, and this
 * repository already is: the workspace links resolve with no aliases,
 * `jsxImportSource` comes from `tsconfig.base.json`, and a live
 * example's worker is bundled by the same `new Worker(new URL(...))`
 * path the playground's routes use.
 */
export default defineConfig({
  title: 'Gesso',
  description: 'Fast apps your AI can drive, on the web and the desktop: a TypeScript UI toolkit drawn from a worker.',
  cleanUrls: true,
  /**
   * The site again as markdown, for a coding agent: `llms.txt`,
   * `llms-full.txt` and a `.md` beside every page. `llms.ts` says why
   * and what is in them.
   */
  vite: {
    plugins: [llmsFiles(llmsSidebar)],
    /**
     * Module workers, because the live examples share one worker that
     * imports the example it was asked for, and only an ES worker can
     * split into chunks. `src/exampleWorker.ts` says why they share one.
     */
    worker: { format: 'es' },
    /**
     * `worker` ahead of Vite's defaults, as `gesso-vite-plugin` sets
     * them for an application (its `workerConditions` says why). The
     * rich text example's markdown parser has a browser build that
     * reaches for `document` the moment its chunk loads, and in a
     * worker there is none.
     */
    resolve: { conditions: ['worker', ...defaultClientConditions] }
  },
  /**
   * Three faces, from Google Fonts: `Newsreader` sets the display line,
   * `Instrument Sans` the running text, `JetBrains Mono` the code.
   * `brand/README.md` fixes the mark and five colours and names no
   * typeface, so this is the site's own choice rather than the brand's,
   * and it is deliberately not the grotesque every framework site uses.
   * Each stack falls back to a face with close enough metrics that a
   * page laid out before the webfont arrives does not jump.
   */
  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:site_name', content: 'Gesso' }],
    ['meta', { name: 'twitter:card', content: 'summary' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.googleapis.com' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' }],
    [
      'link',
      {
        rel: 'stylesheet',
        href: 'https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;500&family=Newsreader:opsz,wght@6..72,200;6..72,300;6..72,400&display=swap'
      }
    ]
  ],
  themeConfig: {
    logo: '/gesso-mark.svg',
    /**
     * Search, in the browser, over an index built at build time.
     *
     * `local` rather than a hosted index because the site has no
     * hosting and no crawler behind it yet, and because the whole index
     * is a lazily loaded chunk: nothing is fetched until the reader
     * opens the box. At eighty-nine pages the index is 834 kB, 214 kB
     * over the wire, plus 62 kB for the search box itself. That is the
     * cost of the feature, and only the readers who use it pay it.
     *
     * It indexes the rendered prose, so what a reader can find is what
     * the pages say rather than what the examples do: a `<LiveExample>`
     * is a canvas, and a snippet quoted from `src/examples` is in the
     * page and therefore in the index. Searching for a component, a
     * prop or a phrase from the middle of a guide page returns the page
     * that owns it, which is the standard this was turned on against.
     */
    search: { provider: 'local' },
    nav: [
      { text: 'Learn', link: '/guide/what-is-gesso', activeMatch: `^/(${LEARN_FOLDERS.join('|')})/` },
      { text: 'Components', link: '/components/', activeMatch: '^/components/' },
      { text: 'Recipes', link: '/recipes/settings-page', activeMatch: '^/recipes/' },
      { text: 'Reference', link: '/reference/api', activeMatch: '^/(reference|tooling)/' }
    ],
    sidebar: sidebarByFolder
  }
});
