/**
 * The author-facing slice of the public API, curated by hand.
 *
 * `packages/*\/api/*.api.d.ts` is the honest record of what each package
 * exports, but it is the whole surface: 883 names for `gesso-core`
 * alone, most of them internal machinery an application never types.
 * An index a reader can use needs a shorter list, and something has to
 * decide what belongs on it.
 *
 * That list lives here, in the docs, rather than as an `exports` split
 * in the packages, which is the cheaper half of the choice. A file here can be edited by whoever
 * writes a page, costs the packages nothing, and cannot change what is
 * published by accident. If the packages later grow a deliberate
 * author-facing entry point, this file becomes its test rather than its
 * replacement.
 *
 * The seed was mechanical: every name imported from a `gesso-*` package anywhere
 * under `apps/docs`, in a page, an example, or the site's own theme
 * components. Importing a name is not teaching it, though: an example
 * can use a type that no page ever mentions. So a name stays on the
 * list only while a page names it, and links to that page. A name that
 * no page names is left off until a page teaches it; the index is a
 * way into the pages, not a second copy of the API reports.
 *
 * Three things are checked when `pnpm docs:reference` runs, and all
 * fail the build rather than printing a warning:
 *
 *   - every `name` here is exported by the package named in `package`,
 *     according to that package's committed API report
 *   - every `page` here resolves to a markdown file on this site
 *   - that page names the entry in code: an inline code span, a code
 *     block, or a snippet it quotes with `<<<`. A word in running prose
 *     does not count, because `to`, `select` and `Text` are words too.
 *
 * `what` is written by hand and deliberately short. It is not the
 * TSDoc: the source comments explain a decision to someone changing the
 * code, which is a different job from telling a reader what a name is
 * for.
 */

/** The packages that carry an API report. */
export type SurfacePackage = 'core' | 'framework' | 'components' | 'testing' | 'devtools';

/** One name on the index. */
export interface AuthorSurfaceEntry {
  /** The exported name, exactly as it is imported. */
  readonly name: string;
  /** The package that exports it. */
  readonly package: SurfacePackage;
  /** The group it is listed under; must be a title in `AUTHOR_SURFACE_GROUPS`. */
  readonly group: string;
  /** One short line, hand written, saying what it is for. */
  readonly what: string;
  /** The page that teaches it, as a site-absolute link. The page must name it in code. */
  readonly page: string;
}

/** A heading on the generated page, in the order the page reads. */
export interface AuthorSurfaceGroup {
  readonly title: string;
  readonly blurb: string;
}

export const AUTHOR_SURFACE_GROUPS: readonly AuthorSurfaceGroup[] = [
  {
    title: 'Starting an app',
    blurb: 'The two ends of the barrier: what the page calls, and what the worker calls back.'
  },
  {
    title: 'Components and state',
    blurb: 'A component runs once. These are the pieces that let it change afterwards.'
  },
  {
    title: 'Elements',
    blurb: 'The element factories. In a `.tsx` file the intrinsics compile to these, so a page rarely names them.'
  },
  {
    title: 'Modifiers',
    blurb: 'Behaviour attached to an element rather than written into it.'
  },
  {
    title: 'Layout values',
    blurb: 'The lengths and track sizes a layout property accepts.'
  },
  {
    title: 'Colour, theme and type',
    blurb: 'The environment values every element inherits, and the tokens that name them.'
  },
  {
    title: 'Motion',
    blurb: 'Enter and exit states, springs, and the service that runs them.'
  },
  {
    title: 'Services',
    blurb: 'Injected with `ctx.inject`. Each one owns a capability the worker cannot reach directly.'
  },
  {
    title: 'Routing',
    blurb: 'Typed routes, and the outlet that renders whichever one matched.'
  },
  {
    title: 'Channels and the barrier',
    blurb:
      'The typed message path between the thread that owns the data, usually the application worker, and the render worker.'
  },
  {
    title: 'The node graph',
    blurb: 'What an element becomes once it is mounted, as a `ref` callback, a test or a devtool receives it.'
  },
  {
    title: 'Semantics',
    blurb:
      'The states a node declares to the accessibility mirror, and the batch that carries its changes to the shell.'
  },
  {
    title: 'Input',
    blurb: 'What a pointer handler receives.'
  },
  {
    title: 'Media',
    blurb: 'Images, video and icons, and the resolvers that load, decode and rasterize them in the render worker.'
  },
  {
    title: 'Components',
    blurb:
      'A selection of what `gesso-components` exports, with the option types they take. [Components](/components/) lists every component.'
  },
  {
    title: 'Testing',
    blurb: 'Rendering a tree in node and querying it through the semantics it publishes.'
  },
  {
    title: 'Devtools',
    blurb: 'Panels mounted on the shell thread, beside the canvas rather than inside it.'
  }
] as const;

export const AUTHOR_SURFACE: readonly AuthorSurfaceEntry[] = [
  // Starting an app
  {
    name: 'createApp',
    package: 'framework',
    group: 'Starting an app',
    what: 'Starts a render worker against a canvas, from the shell thread.',
    page: '/guide/workers'
  },
  {
    name: 'renderRoot',
    package: 'framework',
    group: 'Starting an app',
    what: 'Mounts a tree inside the render worker. The last line of every worker entry file.',
    page: '/guide/workers'
  },
  {
    name: 'WorkerApp',
    package: 'framework',
    group: 'Starting an app',
    what: 'What `createApp` returns: mount it on an element, dispose it when the page leaves.',
    page: '/reference/render-worker-protocol'
  },
  {
    name: 'WorkerHandle',
    package: 'framework',
    group: 'Starting an app',
    what: 'A worker a channel can open a port on, so several channels can share one.',
    page: '/structure/channels-and-the-barrier'
  },

  // Components and state
  {
    name: 'createComponent',
    package: 'framework',
    group: 'Components and state',
    what: 'Makes a component element from a component and its props, without running it. A component tag in JSX compiles to it.',
    page: '/guide/testing'
  },
  {
    name: 'ComponentContext',
    package: 'framework',
    group: 'Components and state',
    what: 'The second argument to a component: `inject`, `channel`, `onMount`, `onUnmount`, `effect`, `bounds` and `environment`.',
    page: '/guide/component-context'
  },
  {
    name: 'Inputs',
    package: 'framework',
    group: 'Components and state',
    what: 'Wraps a props type so every prop arrives as a cell rather than a value.',
    page: '/guide/components-run-once'
  },
  {
    name: 'input',
    package: 'framework',
    group: 'Components and state',
    what: "An input cell: a class component's input with its default, or `input(inputs.label, fallback)` to give an optional prop one.",
    page: '/guide/cells-and-bindings'
  },
  {
    name: 'internalState',
    package: 'framework',
    group: 'Components and state',
    what: 'State a component owns. Read it, write it, bind it into the tree.',
    page: '/guide/cells-and-bindings'
  },
  {
    name: 'computed',
    package: 'framework',
    group: 'Components and state',
    what: 'A cell that is a function of what it reads. The one derivation to reach for.',
    page: '/guide/cells-and-bindings'
  },
  {
    name: 'select',
    package: 'framework',
    group: 'Components and state',
    what: 'One field, or one projection, of a cell, as a cell. Structural by default.',
    page: '/guide/cells-and-bindings'
  },
  {
    name: 'Each',
    package: 'framework',
    group: 'Components and state',
    what: 'A keyed list: `<Each of={rows} by="id">{row => ...}</Each>`.',
    page: '/guide/lists-and-conditionals'
  },
  {
    name: 'Show',
    package: 'framework',
    group: 'Components and state',
    what: 'One child while a condition holds, with a stable key and no node of its own.',
    page: '/guide/lists-and-conditionals'
  },
  {
    name: 'rowSource',
    package: 'framework',
    group: 'Components and state',
    what: 'Rows loaded a range at a time as a grid shows them, sorted and filtered where they are kept.',
    page: '/recipes/server-rows'
  },
  {
    name: 'pagesOf',
    package: 'framework',
    group: 'Components and state',
    what: 'Answers a `RowQuery` from an array: one page, filtered and sorted.',
    page: '/recipes/server-rows'
  },
  {
    name: 'RowQuery',
    package: 'framework',
    group: 'Components and state',
    what: 'One range of rows asked for: where it starts, how many, the sort and the filter.',
    page: '/recipes/server-rows'
  },
  {
    name: 'RowPage',
    package: 'framework',
    group: 'Components and state',
    what: 'The answer to a `RowQuery`: the rows, and how many there are in all.',
    page: '/recipes/server-rows'
  },
  {
    name: 'RowGroup',
    package: 'framework',
    group: 'Components and state',
    what: 'One group of the rows in a `RowPage`: the value they share, and how many there are.',
    page: '/recipes/grouped-rows'
  },
  {
    name: 'RowHeading',
    package: 'framework',
    group: 'Components and state',
    what: 'The heading of a group as a grid has it: what it is grouped by, its value, its count and whether it is open.',
    page: '/recipes/grouped-rows'
  },
  {
    name: 'resource',
    package: 'framework',
    group: 'Components and state',
    what: 'A keyed request with a status, a value, an error and a retry. A stale answer cannot win.',
    page: '/recipes/loading-and-saving'
  },
  {
    name: 'mutate',
    package: 'framework',
    group: 'Components and state',
    what: 'An optimistic change to a cell, with a rollback that does not clobber a newer one.',
    page: '/recipes/loading-and-saving'
  },
  {
    name: 'debounced',
    package: 'framework',
    group: 'Components and state',
    what: 'A cell that follows its source once it has stopped moving.',
    page: '/recipes/loading-and-saving'
  },
  {
    name: 'throttled',
    package: 'framework',
    group: 'Components and state',
    what: 'A cell that follows its source at most once every so often, leading and trailing.',
    page: '/recipes/loading-and-saving'
  },
  {
    name: 'UiChild',
    package: 'core',
    group: 'Components and state',
    what: 'Anything that can be a child: an element, a component, or an Observable of either.',
    page: '/guide/cells-and-bindings'
  },
  {
    name: 'Presence',
    package: 'framework',
    group: 'Components and state',
    what: 'Keeps a child mounted while it plays its exit, then removes it.',
    page: '/appearance/enter-and-exit'
  },

  // Elements
  {
    name: 'Box',
    package: 'core',
    group: 'Elements',
    what: 'A rectangle with properties and children. The `<box>` intrinsic.',
    page: '/access/semantics'
  },
  {
    name: 'Row',
    package: 'core',
    group: 'Elements',
    what: 'A box laid out along the x axis. The `<row>` intrinsic.',
    page: '/guide/installation'
  },
  {
    name: 'Text',
    package: 'core',
    group: 'Elements',
    what: 'A run of text, measured and broken into lines. The `<text>` intrinsic.',
    page: '/guide/installation'
  },
  {
    name: 'LazyColumn',
    package: 'core',
    group: 'Elements',
    what: 'A column that builds only the rows inside the window it is asked for.',
    page: '/layout/virtualization'
  },

  // Modifiers
  {
    name: 'UiModifier',
    package: 'core',
    group: 'Modifiers',
    what: 'What a `modifiers` array holds: a modifier kind and its arguments, with an optional `key` to tell two of one kind apart.',
    page: '/components/'
  },
  {
    name: 'defineModifier',
    package: 'core',
    group: 'Modifiers',
    what: 'Declares a modifier kind, with the attach and detach it runs.',
    page: '/interaction/modifiers'
  },
  {
    name: 'interactive',
    package: 'core',
    group: 'Modifiers',
    what: 'Hover and press: publishes `visualState` and writes the `hovered` and `pressed` property values while each lasts.',
    page: '/interaction/modifiers'
  },
  {
    name: 'bundle',
    package: 'core',
    group: 'Modifiers',
    what: 'A set of modifiers named once and attached as one, built at module level.',
    page: '/interaction/modifiers'
  },
  {
    name: 'focusRing',
    package: 'core',
    group: 'Modifiers',
    what: 'Paints a ring while the element holds focus.',
    page: '/interaction/focus-and-traps'
  },
  {
    name: 'autoFocus',
    package: 'core',
    group: 'Modifiers',
    what: 'Takes focus once, when the element mounts.',
    page: '/interaction/focus-and-traps'
  },
  {
    name: 'draggable',
    package: 'core',
    group: 'Modifiers',
    what: 'Turns pointer drags on the element into an offset stream.',
    page: '/interaction/touch-and-gestures'
  },
  {
    name: 'measure',
    package: 'core',
    group: 'Modifiers',
    what: "Reports the element's box into your `Subject` whenever it moves: where it is drawn, in pointer coordinates.",
    page: '/interaction/modifiers'
  },
  {
    name: 'scrollPosition',
    package: 'core',
    group: 'Modifiers',
    what: "Reports a scroll container's offset as it changes and when it settles. Bind `scrollY` to restore one.",
    page: '/layout/overflow-and-scrolling'
  },
  {
    name: 'animateLayout',
    package: 'core',
    group: 'Modifiers',
    what: 'Animates the element from its previous box to its new one after a layout change.',
    page: '/appearance/motion'
  },
  {
    name: 'sharedElement',
    package: 'core',
    group: 'Modifiers',
    what: 'Matches an element across two trees by name, so it moves rather than swaps.',
    page: '/appearance/shared-elements'
  },
  {
    name: 'videoSource',
    package: 'core',
    group: 'Modifiers',
    what: 'Plays a video into the element, and reports its state and its transport through callbacks.',
    page: '/interaction/modifiers'
  },
  {
    name: 'tooltip',
    package: 'components',
    group: 'Modifiers',
    what: 'Attaches a tooltip to any element, positioned by the overlay service.',
    page: '/components/tooltip'
  },

  // Layout values
  {
    name: 'auto',
    package: 'core',
    group: 'Layout values',
    what: 'Size from content, written out: the same as leaving a length unset.',
    page: '/guide/layout-basics'
  },
  {
    name: 'percent',
    package: 'core',
    group: 'Layout values',
    what: 'A length relative to the containing block, as `percent(100)`.',
    page: '/guide/layout-basics'
  },
  {
    name: 'fr',
    package: 'core',
    group: 'Layout values',
    what: 'A grid track that takes a share of the space left over.',
    page: '/layout/grid'
  },
  {
    name: 'minmax',
    package: 'core',
    group: 'Layout values',
    what: 'A grid track with a floor and a ceiling.',
    page: '/layout/grid'
  },
  {
    name: 'repeat',
    package: 'core',
    group: 'Layout values',
    what: 'Repeats a run of track sizes a number of times, or as many as fit (`auto-fit`, `auto-fill`).',
    page: '/layout/grid'
  },
  {
    name: 'UiAlignment',
    package: 'core',
    group: 'Layout values',
    what: 'What the `x` and `y` alignment properties accept. `selfX` and `selfY` take `UiSelfAlignment`.',
    page: '/guide/layout-basics'
  },
  {
    name: 'UiFlexWrap',
    package: 'core',
    group: 'Layout values',
    what: 'What `flexWrap` accepts: `nowrap`, `wrap`, `wrap-reverse`.',
    page: '/layout/flex'
  },
  {
    name: 'ObjectFit',
    package: 'core',
    group: 'Layout values',
    what: 'How an image or video fills its box: `fill`, `cover`, `contain`, `none`.',
    page: '/components/video-player'
  },

  // Colour, theme and type
  {
    name: 'UiTheme',
    package: 'core',
    group: 'Colour, theme and type',
    what: 'A palette and a type scale, provided once and inherited by everything below.',
    page: '/appearance/themes-and-the-environment'
  },
  {
    name: 'lightTheme',
    package: 'core',
    group: 'Colour, theme and type',
    what: 'The light theme that ships with the framework.',
    page: '/guide/appearance'
  },
  {
    name: 'withDensity',
    package: 'core',
    group: 'Colour, theme and type',
    what: 'The same theme at another density. Scales the spacing scale and nothing else.',
    page: '/appearance/themes-and-the-environment'
  },
  {
    name: 'withContrast',
    package: 'core',
    group: 'Colour, theme and type',
    what: 'The same theme with every foreground raised to a 7:1 ratio against its ground.',
    page: '/appearance/themes-and-the-environment'
  },
  {
    name: 'defineThemeExtension',
    package: 'core',
    group: 'Colour, theme and type',
    what: 'A token group of your own on a theme, typed, with no change to `UiTheme`.',
    page: '/appearance/themes-and-the-environment'
  },
  {
    name: 'withThemeExtension',
    package: 'core',
    group: 'Colour, theme and type',
    what: 'The same theme carrying one extension’s tokens.',
    page: '/appearance/themes-and-the-environment'
  },
  {
    name: 'themeExtension',
    package: 'core',
    group: 'Colour, theme and type',
    what: 'Reads a token group back off a theme, completing on its names.',
    page: '/appearance/themes-and-the-environment'
  },
  {
    name: 'controlTokens',
    package: 'components',
    group: 'Colour, theme and type',
    what: 'The theme extension the controls draw with: corner radii, button tokens and field tokens. Change it with `withThemeExtension`.',
    page: '/components/restyling'
  },
  {
    name: 'codeTokens',
    package: 'components',
    group: 'Colour, theme and type',
    what: 'The theme extension `CodeEditor` draws with: its font and the colour of each kind of run. Change it with `withThemeExtension`.',
    page: '/components/code-editor'
  },
  {
    name: 'darkTheme',
    package: 'core',
    group: 'Colour, theme and type',
    what: 'The dark theme that ships with the framework.',
    page: '/guide/appearance'
  },
  {
    name: 'lightColors',
    package: 'core',
    group: 'Colour, theme and type',
    what: 'The light palette on its own, for a theme that keeps the colours and changes the type.',
    page: '/appearance/themes-and-the-environment'
  },
  {
    name: 'UiColors',
    package: 'core',
    group: 'Colour, theme and type',
    what: 'The token set a palette has to fill: `background`, `surface`, `primary`, `text`, `textMuted`, `border` and the rest.',
    page: '/appearance/themes-and-the-environment'
  },
  {
    name: 'UiTypography',
    package: 'core',
    group: 'Colour, theme and type',
    what: 'The type scale in a theme: `body`, `bodyLarge`, `bodySmall`, `headline`, `title` and `label`.',
    page: '/appearance/typography'
  },
  {
    name: 'UiTextStyle',
    package: 'core',
    group: 'Colour, theme and type',
    what: 'One step of the scale: family, size, weight, line height, letter spacing, colour, alignment and direction.',
    page: '/appearance/typography'
  },
  {
    name: 'UiFontWeight',
    package: 'core',
    group: 'Colour, theme and type',
    what: 'What `fontWeight` accepts: a number, a numeric string, or a CSS keyword.',
    page: '/appearance/typography'
  },
  {
    name: 'UiEnvironmentKeys',
    package: 'core',
    group: 'Colour, theme and type',
    what: 'The keys a scoped environment value can be provided under.',
    page: '/appearance/themes-and-the-environment'
  },
  {
    name: 'ColorScheme',
    package: 'framework',
    group: 'Colour, theme and type',
    what: 'The appearance signal the shell reports: `light` or `dark`.',
    page: '/recipes/appearance-setting'
  },

  // Motion
  {
    name: 'fade',
    package: 'core',
    group: 'Motion',
    what: 'An enter or exit state that animates opacity.',
    page: '/appearance/enter-and-exit'
  },
  {
    name: 'scaleFrom',
    package: 'core',
    group: 'Motion',
    what: 'An enter or exit state that animates scale.',
    page: '/appearance/enter-and-exit'
  },
  {
    name: 'slideUp',
    package: 'core',
    group: 'Motion',
    what: 'An enter or exit state that animates a vertical offset.',
    page: '/appearance/enter-and-exit'
  },
  {
    name: 'spring',
    package: 'core',
    group: 'Motion',
    what: 'A spring transition, by token or by stiffness and damping.',
    page: '/appearance/motion'
  },
  {
    name: 'AnimationService',
    package: 'framework',
    group: 'Motion',
    what: 'Runs the animations on the frame clock, and honours reduced motion.',
    page: '/appearance/motion'
  },

  // Services
  {
    name: 'ShellService',
    package: 'framework',
    group: 'Services',
    what: 'What the worker knows of the page (appearance, contrast, pointer, insets, window focus) and the requests it sends to it.',
    page: '/structure/shell-services'
  },
  {
    name: 'OverlayService',
    package: 'framework',
    group: 'Services',
    what: 'Mounts a layer above the app: dialogs, menus, tooltips and toasts.',
    page: '/layout/positioning-and-overlays'
  },
  {
    name: 'useOverlay',
    package: 'components',
    group: 'Services',
    what: "The handle for one component's overlay entry, in the nearest `OverlayScope` or the runtime's own layer.",
    page: '/layout/positioning-and-overlays'
  },
  {
    name: 'FocusService',
    package: 'framework',
    group: 'Services',
    what: 'Owns focus: where it is, where tab sends it, and which trap holds it.',
    page: '/interaction/focus-and-traps'
  },
  {
    name: 'FindService',
    package: 'framework',
    group: 'Services',
    what: 'Searches the text in the tree, because browser find cannot see a canvas.',
    page: '/interaction/find'
  },
  {
    name: 'RouterService',
    package: 'framework',
    group: 'Services',
    what: 'The current route, and the navigation the app performs on it.',
    page: '/structure/routing'
  },

  // Routing
  {
    name: 'route',
    package: 'framework',
    group: 'Routing',
    what: 'Declares one route, with its path parameters typed from the path string.',
    page: '/structure/routing'
  },
  {
    name: 'to',
    package: 'framework',
    group: 'Routing',
    what: 'Builds a target for a route, refusing a missing or misspelt parameter.',
    page: '/structure/routing'
  },
  {
    name: 'RouterOutlet',
    package: 'framework',
    group: 'Routing',
    what: 'Renders whichever route matched, and swaps the tree when it changes.',
    page: '/structure/routing'
  },
  {
    name: 'OutletProps',
    package: 'framework',
    group: 'Routing',
    what: "What a layout route's component takes: `outlet`, the child route's screen to place in the layout.",
    page: '/structure/routing'
  },

  // Channels and the barrier
  {
    name: 'channel',
    package: 'framework',
    group: 'Channels and the barrier',
    what: 'Declares a typed channel: a view the worker reads, and commands it sends.',
    page: '/structure/channels-and-the-barrier'
  },
  {
    name: 'defineChannel',
    package: 'framework',
    group: 'Channels and the barrier',
    what: 'The same token from one object, so the view keys and their initial values are written once.',
    page: '/structure/channels-and-the-barrier'
  },
  {
    name: 'provide',
    package: 'framework',
    group: 'Channels and the barrier',
    what: 'Serves a channel over a port, from the thread that owns its data.',
    page: '/structure/channels-and-the-barrier'
  },
  {
    name: 'ChannelSource',
    package: 'framework',
    group: 'Channels and the barrier',
    what: 'What a provider serves: an Observable per view key, and the command and query handlers.',
    page: '/structure/channels-and-the-barrier'
  },
  {
    name: 'ChannelPort',
    package: 'framework',
    group: 'Channels and the barrier',
    what: 'The message port a channel runs over. A `MessagePort` satisfies it.',
    page: '/structure/channels-and-the-barrier'
  },
  {
    name: 'serveChannels',
    package: 'framework',
    group: 'Channels and the barrier',
    what: 'Serves a set of channels from an application worker, and returns the teardown.',
    page: '/recipes/loading-and-saving'
  },
  {
    name: 'Patch',
    package: 'framework',
    group: 'Channels and the barrier',
    what: 'One change to a projected view, as it crosses the barrier.',
    page: '/structure/channels-and-the-barrier'
  },
  {
    name: 'isChannelHostMessage',
    package: 'framework',
    group: 'Channels and the barrier',
    what: 'Narrows a `message` event to something the host sent.',
    page: '/structure/channels-and-the-barrier'
  },
  {
    name: 'isChannelClientMessage',
    package: 'framework',
    group: 'Channels and the barrier',
    what: 'Narrows a `message` event to something the client sent.',
    page: '/structure/channels-and-the-barrier'
  },

  // The node graph
  {
    name: 'UiNode',
    package: 'core',
    group: 'The node graph',
    what: 'A mounted element: its properties, its layout record, and its children.',
    page: '/interaction/focus-and-traps'
  },

  // Semantics
  {
    name: 'UiSemanticsUpdate',
    package: 'core',
    group: 'Semantics',
    what: 'A batch of semantics changes crossing to the shell in one message.',
    page: '/reference/render-worker-protocol'
  },
  {
    name: 'UiSemanticState',
    package: 'core',
    group: 'Semantics',
    what: 'What the `states` property accepts: `checked`, `expanded`, `busy`, and the rest.',
    page: '/access/keyboard'
  },

  // Input
  {
    name: 'UiPointerEvent',
    package: 'core',
    group: 'Input',
    what: 'A pointer event as it reaches a node: canvas-space `x` and `y`, buttons, modifiers and the device.',
    page: '/components/menu'
  },

  // Media
  {
    name: 'UiImage',
    package: 'core',
    group: 'Media',
    what: 'What the `image` property holds: a decoded `ImageBitmap`.',
    page: '/components/image'
  },
  {
    name: 'ImageResolver',
    package: 'core',
    group: 'Media',
    what: 'The contract an application implements to turn a source into a bitmap.',
    page: '/media/images-and-the-resolver'
  },
  {
    name: 'DefaultImageResolver',
    package: 'core',
    group: 'Media',
    what: 'The resolver that ships: fetch, decode, cache, and share in-flight requests.',
    page: '/media/images-and-the-resolver'
  },
  {
    name: 'FetchQueue',
    package: 'core',
    group: 'Media',
    what: 'Fetches at most so many at once, each with a time limit: what the default resolvers fetch through.',
    page: '/media/images-and-the-resolver'
  },
  {
    name: 'FetchTimeoutError',
    package: 'core',
    group: 'Media',
    what: "The rejection of a fetch that ran past its queue's time limit.",
    page: '/media/images-and-the-resolver'
  },
  {
    name: 'UiVideoSurface',
    package: 'core',
    group: 'Media',
    what: 'A frame source the painter draws: its identity stays the same while `frame` changes and `version` counts frames.',
    page: '/media/video'
  },
  {
    name: 'VideoPlayback',
    package: 'core',
    group: 'Media',
    what: 'An opened video, as a resolver returns it: its surface, size, duration, frame duration and position.',
    page: '/media/video'
  },
  {
    name: 'VideoResolver',
    package: 'core',
    group: 'Media',
    what: 'The contract for opening a video source and driving it.',
    page: '/media/video'
  },
  {
    name: 'IconRasterizer',
    package: 'core',
    group: 'Media',
    what: 'Turns icon path data into a bitmap at the size and scale it will be drawn.',
    page: '/media/icons'
  },

  // Components
  {
    name: 'Accordion',
    package: 'components',
    group: 'Components',
    what: 'Sections that expand one at a time, or several.',
    page: '/components/accordion'
  },
  {
    name: 'AccordionSection',
    package: 'components',
    group: 'Components',
    what: 'One section: its value, its label, its content, and whether it is disabled.',
    page: '/components/accordion'
  },
  {
    name: 'Alert',
    package: 'components',
    group: 'Components',
    what: 'A banner that stays on the screen, in one of the three tones.',
    page: '/components/alert'
  },
  {
    name: 'Avatar',
    package: 'components',
    group: 'Components',
    what: 'A face, falling back to initials and then to a glyph.',
    page: '/components/avatar'
  },
  {
    name: 'Badge',
    package: 'components',
    group: 'Components',
    what: 'A count or a short marker on something else, silent unless it is named.',
    page: '/components/badge'
  },
  {
    name: 'Breadcrumb',
    package: 'components',
    group: 'Components',
    what: 'The trail to where you are, whose last crumb is not a link.',
    page: '/components/breadcrumb'
  },
  {
    name: 'BreadcrumbItem',
    package: 'components',
    group: 'Components',
    what: 'One crumb: its value and the word on it.',
    page: '/components/breadcrumb'
  },
  {
    name: 'Button',
    package: 'components',
    group: 'Components',
    what: 'The themed action control: one `label` that is both the words and the name, with `variant`, `tone` and `size`.',
    page: '/components/button'
  },
  {
    name: 'Card',
    package: 'components',
    group: 'Components',
    what: 'A bordered surface with padding and an optional title, announced as a group.',
    page: '/components/card'
  },
  {
    name: 'Chart',
    package: 'components',
    group: 'Components',
    what: 'Line, area, bar and scatter charts of plain rows, with a tooltip, keyboard access to every point and a table view.',
    page: '/components/chart'
  },
  {
    name: 'Checkbox',
    package: 'components',
    group: 'Components',
    what: 'A box that is checked or not, with a label, validation and an error message.',
    page: '/components/checkbox'
  },
  {
    name: 'Chip',
    package: 'components',
    group: 'Components',
    what: 'A pill that is on or off, for a row of filters; a toggle button that reports pressed.',
    page: '/components/chip'
  },
  {
    name: 'CodeEditor',
    package: 'components',
    group: 'Components',
    what: 'An editor for source code of any length, with colours, several carets, undo and wrapping.',
    page: '/components/code-editor'
  },
  {
    name: 'Combobox',
    package: 'components',
    group: 'Components',
    what: 'A text field that filters a list as you type, for one value or several.',
    page: '/components/combobox'
  },
  {
    name: 'CommandPalette',
    package: 'components',
    group: 'Components',
    what: 'Every command an application has, found by typing, with fuzzy ranking and group headings.',
    page: '/components/command-palette'
  },
  {
    name: 'ContextMenus',
    package: 'components',
    group: 'Components',
    what: "Wraps the app root once and puts back the menus a browser opens on a right-click or the Menu key: cut, copy and paste over a field, a link's items, and a node's own menu.",
    page: '/components/context-menus'
  },
  {
    name: 'DataColumn',
    package: 'components',
    group: 'Components',
    what: 'One column: its header, its width, and how it reads a row.',
    page: '/components/data-table'
  },
  {
    name: 'DataGrid',
    package: 'components',
    group: 'Components',
    what: 'A spreadsheet of any size: cells walked with the keyboard and edited in place, sorting, frozen rows and columns, ranges, copy and paste.',
    page: '/components/data-grid'
  },
  {
    name: 'DataTable',
    package: 'components',
    group: 'Components',
    what: 'A sortable table over a row array or a `rowSource`, virtualized down the column.',
    page: '/components/data-table'
  },
  {
    name: 'DataTableSort',
    package: 'components',
    group: 'Components',
    what: 'Which column the table is sorted by, and in which direction.',
    page: '/components/data-table'
  },
  {
    name: 'DatePicker',
    package: 'components',
    group: 'Components',
    what: 'A calendar date chosen from a month, kept as a `YYYY-MM-DD` string.',
    page: '/components/date-picker'
  },
  {
    name: 'Dialog',
    package: 'components',
    group: 'Components',
    what: 'A modal surface in the overlay layer, with focus held inside it.',
    page: '/components/dialog'
  },
  {
    name: 'Divider',
    package: 'components',
    group: 'Components',
    what: 'A rule between things, horizontal or vertical.',
    page: '/components/divider'
  },
  {
    name: 'Drawer',
    package: 'components',
    group: 'Components',
    what: 'A panel that slides in from an edge of the window, modal or beside the page.',
    page: '/components/drawer'
  },
  {
    name: 'FindBar',
    package: 'components',
    group: 'Components',
    what: 'The search bar over `FindService`, with match count and stepping.',
    page: '/components/find-bar'
  },
  {
    name: 'Icon',
    package: 'components',
    group: 'Components',
    what: 'A glyph drawn from SVG path data, rasterized at the size it is drawn; decorative unless it has a `label`.',
    page: '/components/icon'
  },
  {
    name: 'Image',
    package: 'components',
    group: 'Components',
    what: 'An image with a fit, a placeholder, and an error state.',
    page: '/components/image'
  },
  {
    name: 'KeyCap',
    package: 'components',
    group: 'Components',
    what: 'A keyboard shortcut drawn as key caps.',
    page: '/components/shortcut-sheet'
  },
  {
    name: 'LazyList',
    package: 'components',
    group: 'Components',
    what: 'A virtualized list that builds only the rows in the window.',
    page: '/components/lazy-list'
  },
  {
    name: 'Link',
    package: 'components',
    group: 'Components',
    what: 'Words that go somewhere, announced as a link rather than a button.',
    page: '/components/link'
  },
  {
    name: 'Menu',
    package: 'components',
    group: 'Components',
    what: 'A menu in the overlay layer, with roving focus, submenus and an optional search field.',
    page: '/components/menu'
  },
  {
    name: 'MenuBar',
    package: 'components',
    group: 'Components',
    what: 'Menu titles along a strip, one panel open at a time, with arrows that walk between menus.',
    page: '/components/menu-bar'
  },
  {
    name: 'MenuItem',
    package: 'components',
    group: 'Components',
    what: 'One item: its label, its shortcut, whether it is enabled.',
    page: '/components/menu'
  },
  {
    name: 'Meter',
    package: 'components',
    group: 'Components',
    what: 'A measurement inside a known range, with bands that decide its tone.',
    page: '/components/meter'
  },
  {
    name: 'NavigationRail',
    package: 'components',
    group: 'Components',
    what: "An application's destinations down its side, the current one marked, with one tab stop.",
    page: '/components/navigation-rail'
  },
  {
    name: 'NumberInput',
    package: 'components',
    group: 'Components',
    what: 'A numeric field with steppers, a range, and keyboard stepping.',
    page: '/components/number-input'
  },
  {
    name: 'Pagination',
    package: 'components',
    group: 'Components',
    what: 'The strip of page numbers under a paged list.',
    page: '/components/pagination'
  },
  {
    name: 'DockLayout',
    package: 'components',
    group: 'Components',
    what: 'Panels the reader drags beside one another, stacks as tabs and resizes, in a layout to save.',
    page: '/components/dock-layout'
  },
  {
    name: 'PanelGroup',
    package: 'components',
    group: 'Components',
    what: 'Three or more resizable panels, sized in pixels, that can fold away.',
    page: '/components/panel-group'
  },
  {
    name: 'Popover',
    package: 'components',
    group: 'Components',
    what: 'A non-modal panel anchored to its trigger, closed by a click outside it.',
    page: '/components/popover'
  },
  {
    name: 'ProgressBar',
    package: 'components',
    group: 'Components',
    what: 'Determinate or indeterminate progress.',
    page: '/components/progress-bar'
  },
  {
    name: 'RadioGroup',
    package: 'components',
    group: 'Components',
    what: 'One choice from several, with arrow keys moving the selection.',
    page: '/components/radio-group'
  },
  {
    name: 'RadioOption',
    package: 'components',
    group: 'Components',
    what: 'One option: its value, its label, whether it is enabled.',
    page: '/components/radio-group'
  },
  {
    name: 'RangeSlider',
    package: 'components',
    group: 'Components',
    what: 'A low and a high value chosen from one range with two thumbs.',
    page: '/components/range-slider'
  },
  {
    name: 'RichTextEditor',
    package: 'components',
    group: 'Components',
    what: 'Markdown edited as formatted text, kept as the markdown string the app stores.',
    page: '/components/rich-text-editor'
  },
  {
    name: 'RichTextView',
    package: 'components',
    group: 'Components',
    what: 'Draws markdown as formatted text, read-only.',
    page: '/components/rich-text-view'
  },
  {
    name: 'ScrollArea',
    package: 'components',
    group: 'Components',
    what: 'Scrolls content taller than its box, with fades that show there is more.',
    page: '/components/scroll-area'
  },
  {
    name: 'SegmentedControl',
    package: 'components',
    group: 'Components',
    what: 'One value chosen from a few, laid out as one track of segments.',
    page: '/components/segmented-control'
  },
  {
    name: 'SegmentedOption',
    package: 'components',
    group: 'Components',
    what: 'One segment: its value, its label and whether it can be chosen.',
    page: '/components/segmented-control'
  },
  {
    name: 'Select',
    package: 'components',
    group: 'Components',
    what: 'A listbox in the overlay layer, opened from a closed control.',
    page: '/components/select'
  },
  {
    name: 'SelectOption',
    package: 'components',
    group: 'Components',
    what: 'One option in that list.',
    page: '/components/select'
  },
  {
    name: 'ShortcutSheet',
    package: 'components',
    group: 'Components',
    what: 'Every live keyboard shortcut, listed from the shortcut registry with a filter.',
    page: '/components/shortcut-sheet'
  },
  {
    name: 'Skeleton',
    package: 'components',
    group: 'Components',
    what: 'A stand-in holding the box of content that has not arrived, shimmering if asked.',
    page: '/components/skeleton'
  },
  {
    name: 'SkeletonText',
    package: 'components',
    group: 'Components',
    what: 'A run of stand-in lines, the last one short, for a paragraph still loading.',
    page: '/components/skeleton'
  },
  {
    name: 'Slider',
    package: 'components',
    group: 'Components',
    what: 'A value in a range, dragged or stepped.',
    page: '/components/slider'
  },
  {
    name: 'Spinner',
    package: 'components',
    group: 'Components',
    what: 'A busy indicator, driven by the frame clock.',
    page: '/components/spinner'
  },
  {
    name: 'SplitPane',
    package: 'components',
    group: 'Components',
    what: 'Two panes and a draggable divider between them.',
    page: '/components/split-pane'
  },
  {
    name: 'StatusBar',
    package: 'components',
    group: 'Components',
    what: 'Counts, progress and controls in a line along the bottom of an app window.',
    page: '/components/status-bar'
  },
  {
    name: 'Switch',
    package: 'components',
    group: 'Components',
    what: 'An on or off control, with the thumb at one end of the track.',
    page: '/components/switch'
  },
  {
    name: 'TabBar',
    package: 'components',
    group: 'Components',
    what: 'The documents an application has open, as tabs the person closes, reorders, renames and adds to.',
    page: '/components/tab-bar'
  },
  {
    name: 'TabDefinition',
    package: 'components',
    group: 'Components',
    what: 'One tab in the strip: its value, its label, and whether it is disabled.',
    page: '/components/tabs'
  },
  {
    name: 'Tabs',
    package: 'components',
    group: 'Components',
    what: 'A tab strip and its panel, with arrow keys moving between tabs.',
    page: '/components/tabs'
  },
  {
    name: 'TextArea',
    package: 'components',
    group: 'Components',
    what: 'The same field over several lines.',
    page: '/components/text-input'
  },
  {
    name: 'TextInput',
    package: 'components',
    group: 'Components',
    what: 'A single-line field with selection, an IME path, and a caret.',
    page: '/components/text-input'
  },
  {
    name: 'Toast',
    package: 'components',
    group: 'Components',
    what: 'A transient message in the overlay layer, announced to the mirror.',
    page: '/components/toast'
  },
  {
    name: 'Toolbar',
    package: 'components',
    group: 'Components',
    what: 'A row of controls with one tab stop and roving focus inside.',
    page: '/components/toolbar'
  },
  {
    name: 'Tooltip',
    package: 'components',
    group: 'Components',
    what: 'Wraps its trigger and shows a label beside it after a pause. Prefer the `tooltip` modifier.',
    page: '/components/tooltip'
  },
  {
    name: 'Tour',
    package: 'components',
    group: 'Components',
    what: 'A guided walk through a screen that dims everything but one element and explains it in a card.',
    page: '/components/tour'
  },
  {
    name: 'Tree',
    package: 'components',
    group: 'Components',
    what: 'A virtualized disclosure tree with levels, expansion and selection.',
    page: '/components/tree'
  },
  {
    name: 'TreeNode',
    package: 'components',
    group: 'Components',
    what: 'One node: its key, its label, its children.',
    page: '/components/tree'
  },
  {
    name: 'UnitField',
    package: 'components',
    group: 'Components',
    what: 'A number with a unit, typed, stepped or scrubbed, with a mixed state for a selection whose values differ.',
    page: '/components/inspector'
  },
  {
    name: 'Video',
    package: 'components',
    group: 'Components',
    what: 'A video surface with controls, drawn into the canvas like anything else.',
    page: '/components/video'
  },
  {
    name: 'VideoPlayer',
    package: 'components',
    group: 'Components',
    what: 'A clip someone chooses to watch, with a transport that stays up and captions under the picture.',
    page: '/components/video-player'
  },
  {
    name: 'Viewport',
    package: 'components',
    group: 'Components',
    what: 'Pans and zooms a surface larger than its box, while what is on it stays pressable.',
    page: '/components/viewport'
  },

  // Testing
  {
    name: 'renderTest',
    package: 'testing',
    group: 'Testing',
    what: 'Renders a tree in node, with a canvas double, and returns queries over it.',
    page: '/guide/testing'
  },

  // Devtools
  {
    name: 'createActionLog',
    package: 'devtools',
    group: 'Devtools',
    what: 'Records every command a view sent over a channel and every patch that came back, on one timeline you can rewind.',
    page: '/tooling/the-action-log'
  },
  {
    name: 'mountActionLogPanel',
    package: 'devtools',
    group: 'Devtools',
    what: 'Mounts that log as a panel beside the canvas.',
    page: '/tooling/the-action-log'
  },
  {
    name: 'mountNodeInspector',
    package: 'devtools',
    group: 'Devtools',
    what: 'Mounts the inspector: pick a node, read its resolved properties.',
    page: '/tooling/inspecting-a-node'
  },
  {
    name: 'mountFrameProfiler',
    package: 'devtools',
    group: 'Devtools',
    what: 'Mounts the frame timeline, phase by phase.',
    page: '/tooling/frames-and-phases'
  },
  {
    name: 'mountErrorOverlay',
    package: 'devtools',
    group: 'Devtools',
    what: 'Shows an error from the worker over the canvas, with its stack.',
    page: '/tooling/devtools'
  },
  {
    name: 'mountDevtools',
    package: 'devtools',
    group: 'Devtools',
    what: 'Puts the devtools panel in the page, behind a button and a key. The Vite plugin calls it for you.',
    page: '/tooling/the-devtools-panel'
  },
  {
    name: 'connectDevtools',
    package: 'devtools',
    group: 'Devtools',
    what: 'Registers the app with the page so the Chrome extension, or a panel of your own, finds it.',
    page: '/tooling/the-devtools-panel'
  },
  {
    name: 'mountDevtoolsPanel',
    package: 'devtools',
    group: 'Devtools',
    what: 'Mounts the panel itself, over a port, anywhere in a page.',
    page: '/tooling/the-devtools-panel'
  }
] as const;
