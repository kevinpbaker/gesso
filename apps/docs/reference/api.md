---
description: "The names an application imports from Gesso, grouped by what they are for and linked to the page that teaches each one."
---

# API index

Look up a name you import from Gesso: what it is, which package exports it, and the page that teaches it. The index lists 187 names, grouped by what they are for: the ones a page on this site teaches, not every export. Each name links to the page that teaches it.

## Starting an app

The two ends of the barrier: what the page calls, and what the worker calls back.

| Name | Kind | Package | What it is |
| ---- | ---- | ------- | ---------- |
| [`createApp`](/guide/workers) | function | `gesso-framework` | Starts a render worker against a canvas, from the shell thread. |
| [`renderRoot`](/guide/workers) | function | `gesso-framework` | Mounts a tree inside the render worker. The last line of every worker entry file. |
| [`WorkerApp`](/reference/render-worker-protocol) | class | `gesso-framework` | What `createApp` returns: mount it on an element, dispose it when the page leaves. |
| [`WorkerHandle`](/structure/channels-and-the-barrier) | interface | `gesso-framework` | A worker a channel can open a port on, so several channels can share one. |

## Components and state

A component runs once. These are the pieces that let it change afterwards.

| Name | Kind | Package | What it is |
| ---- | ---- | ------- | ---------- |
| [`createComponent`](/guide/testing) | function | `gesso-framework` | Makes a component element from a component and its props, without running it. A component tag in JSX compiles to it. |
| [`ComponentContext`](/guide/component-context) | interface | `gesso-framework` | The second argument to a component: `inject`, `channel`, `onMount`, `onUnmount`, `effect`, `bounds` and `environment`. |
| [`Inputs`](/guide/components-run-once) | type | `gesso-framework` | Wraps a props type so every prop arrives as a cell rather than a value. |
| [`input`](/guide/cells-and-bindings) | function | `gesso-framework` | An input cell: a class component's input with its default, or `input(inputs.label, fallback)` to give an optional prop one. |
| [`internalState`](/guide/cells-and-bindings) | function | `gesso-framework` | State a component owns. Read it, write it, bind it into the tree. |
| [`computed`](/guide/cells-and-bindings) | function | `gesso-framework` | A cell that is a function of what it reads. The one derivation to reach for. |
| [`select`](/guide/cells-and-bindings) | function | `gesso-framework` | One field, or one projection, of a cell, as a cell. Structural by default. |
| [`Each`](/guide/lists-and-conditionals) | function | `gesso-framework` | A keyed list: `<Each of={rows} by="id">{row => ...}</Each>`. |
| [`Show`](/guide/lists-and-conditionals) | function | `gesso-framework` | One child while a condition holds, with a stable key and no node of its own. |
| [`rowSource`](/recipes/server-rows) | function | `gesso-framework` | Rows loaded a range at a time as a grid shows them, sorted and filtered where they are kept. |
| [`pagesOf`](/recipes/server-rows) | function | `gesso-framework` | Answers a `RowQuery` from an array: one page, filtered and sorted. |
| [`RowQuery`](/recipes/server-rows) | interface | `gesso-framework` | One range of rows asked for: where it starts, how many, the sort and the filter. |
| [`RowPage`](/recipes/server-rows) | interface | `gesso-framework` | The answer to a `RowQuery`: the rows, and how many there are in all. |
| [`RowGroup`](/recipes/grouped-rows) | interface | `gesso-framework` | One group of the rows in a `RowPage`: the value they share, and how many there are. |
| [`RowHeading`](/recipes/grouped-rows) | interface | `gesso-framework` | The heading of a group as a grid has it: what it is grouped by, its value, its count and whether it is open. |
| [`resource`](/recipes/loading-and-saving) | function | `gesso-framework` | A keyed request with a status, a value, an error and a retry. A stale answer cannot win. |
| [`mutate`](/recipes/loading-and-saving) | function | `gesso-framework` | An optimistic change to a cell, with a rollback that does not clobber a newer one. |
| [`debounced`](/recipes/loading-and-saving) | function | `gesso-framework` | A cell that follows its source once it has stopped moving. |
| [`throttled`](/recipes/loading-and-saving) | function | `gesso-framework` | A cell that follows its source at most once every so often, leading and trailing. |
| [`UiChild`](/guide/cells-and-bindings) | type | `gesso-core` | Anything that can be a child: an element, a component, or an Observable of either. |
| [`Presence`](/appearance/enter-and-exit) | function | `gesso-framework` | Keeps a child mounted while it plays its exit, then removes it. |

## Elements

The element factories. In a `.tsx` file the intrinsics compile to these, so a page rarely names them.

| Name | Kind | Package | What it is |
| ---- | ---- | ------- | ---------- |
| [`Box`](/access/semantics) | function | `gesso-core` | A rectangle with properties and children. The `<box>` intrinsic. |
| [`Row`](/guide/installation) | function | `gesso-core` | A box laid out along the x axis. The `<row>` intrinsic. |
| [`Text`](/guide/installation) | function | `gesso-core` | A run of text, measured and broken into lines. The `<text>` intrinsic. |
| [`LazyColumn`](/layout/virtualization) | function | `gesso-core` | A column that builds only the rows inside the window it is asked for. |

## Modifiers

Behaviour attached to an element rather than written into it.

| Name | Kind | Package | What it is |
| ---- | ---- | ------- | ---------- |
| [`UiModifier`](/components/) | interface | `gesso-core` | What a `modifiers` array holds: a modifier kind and its arguments, with an optional `key` to tell two of one kind apart. |
| [`defineModifier`](/interaction/modifiers) | function | `gesso-core` | Declares a modifier kind, with the attach and detach it runs. |
| [`interactive`](/interaction/modifiers) | function | `gesso-core` | Hover and press: publishes `visualState` and writes the `hovered` and `pressed` property values while each lasts. |
| [`bundle`](/interaction/modifiers) | function | `gesso-core` | A set of modifiers named once and attached as one, built at module level. |
| [`focusRing`](/interaction/focus-and-traps) | function | `gesso-core` | Paints a ring while the element holds focus. |
| [`autoFocus`](/interaction/focus-and-traps) | function | `gesso-core` | Takes focus once, when the element mounts. |
| [`draggable`](/interaction/touch-and-gestures) | function | `gesso-core` | Turns pointer drags on the element into an offset stream. |
| [`measure`](/interaction/modifiers) | const | `gesso-core` | Reports the element's box into your `Subject` whenever it moves: where it is drawn, in pointer coordinates. |
| [`scrollPosition`](/layout/overflow-and-scrolling) | const | `gesso-core` | Reports a scroll container's offset as it changes and when it settles. Bind `scrollY` to restore one. |
| [`animateLayout`](/appearance/motion) | const | `gesso-core` | Animates the element from its previous box to its new one after a layout change. |
| [`sharedElement`](/appearance/shared-elements) | const | `gesso-core` | Matches an element across two trees by name, so it moves rather than swaps. |
| [`videoSource`](/interaction/modifiers) | const | `gesso-core` | Plays a video into the element, and reports its state and its transport through callbacks. |
| [`tooltip`](/components/tooltip) | function | `gesso-components` | Attaches a tooltip to any element, positioned by the overlay service. |

## Layout values

The lengths and track sizes a layout property accepts.

| Name | Kind | Package | What it is |
| ---- | ---- | ------- | ---------- |
| [`auto`](/guide/layout-basics) | const | `gesso-core` | Size from content, written out: the same as leaving a length unset. |
| [`percent`](/guide/layout-basics) | function | `gesso-core` | A length relative to the containing block, as `percent(100)`. |
| [`fr`](/layout/grid) | function | `gesso-core` | A grid track that takes a share of the space left over. |
| [`minmax`](/layout/grid) | function | `gesso-core` | A grid track with a floor and a ceiling. |
| [`repeat`](/layout/grid) | function | `gesso-core` | Repeats a run of track sizes a number of times, or as many as fit (`auto-fit`, `auto-fill`). |
| [`UiAlignment`](/guide/layout-basics) | type | `gesso-core` | What the `x` and `y` alignment properties accept. `selfX` and `selfY` take `UiSelfAlignment`. |
| [`UiFlexWrap`](/layout/flex) | type | `gesso-core` | What `flexWrap` accepts: `nowrap`, `wrap`, `wrap-reverse`. |
| [`ObjectFit`](/components/video-player) | type | `gesso-core` | How an image or video fills its box: `fill`, `cover`, `contain`, `none`. |

## Colour, theme and type

The environment values every element inherits, and the tokens that name them.

| Name | Kind | Package | What it is |
| ---- | ---- | ------- | ---------- |
| [`UiTheme`](/appearance/themes-and-the-environment) | interface | `gesso-core` | A palette and a type scale, provided once and inherited by everything below. |
| [`lightTheme`](/guide/appearance) | const | `gesso-core` | The light theme that ships with the framework. |
| [`withDensity`](/appearance/themes-and-the-environment) | function | `gesso-core` | The same theme at another density. Scales the spacing scale and nothing else. |
| [`withContrast`](/appearance/themes-and-the-environment) | function | `gesso-core` | The same theme with every foreground raised to a 7:1 ratio against its ground. |
| [`defineThemeExtension`](/appearance/themes-and-the-environment) | function | `gesso-core` | A token group of your own on a theme, typed, with no change to `UiTheme`. |
| [`withThemeExtension`](/appearance/themes-and-the-environment) | function | `gesso-core` | The same theme carrying one extension’s tokens. |
| [`themeExtension`](/appearance/themes-and-the-environment) | function | `gesso-core` | Reads a token group back off a theme, completing on its names. |
| [`controlTokens`](/components/restyling) | const | `gesso-components` | The theme extension the controls draw with: corner radii, button tokens and field tokens. Change it with `withThemeExtension`. |
| [`codeTokens`](/components/code-editor) | const | `gesso-components` | The theme extension `CodeEditor` draws with: its font and the colour of each kind of run. Change it with `withThemeExtension`. |
| [`darkTheme`](/guide/appearance) | const | `gesso-core` | The dark theme that ships with the framework. |
| [`lightColors`](/appearance/themes-and-the-environment) | const | `gesso-core` | The light palette on its own, for a theme that keeps the colours and changes the type. |
| [`UiColors`](/appearance/themes-and-the-environment) | interface | `gesso-core` | The token set a palette has to fill: `background`, `surface`, `primary`, `text`, `textMuted`, `border` and the rest. |
| [`UiTypography`](/appearance/typography) | interface | `gesso-core` | The type scale in a theme: `body`, `bodyLarge`, `bodySmall`, `headline`, `title` and `label`. |
| [`UiTextStyle`](/appearance/typography) | interface | `gesso-core` | One step of the scale: family, size, weight, line height, letter spacing, colour, alignment and direction. |
| [`UiFontWeight`](/appearance/typography) | type | `gesso-core` | What `fontWeight` accepts: a number, a numeric string, or a CSS keyword. |
| [`UiEnvironmentKeys`](/appearance/themes-and-the-environment) | const | `gesso-core` | The keys a scoped environment value can be provided under. |
| [`ColorScheme`](/recipes/appearance-setting) | type | `gesso-framework` | The appearance signal the shell reports: `light` or `dark`. |

## Motion

Enter and exit states, springs, and the service that runs them.

| Name | Kind | Package | What it is |
| ---- | ---- | ------- | ---------- |
| [`fade`](/appearance/enter-and-exit) | const | `gesso-core` | An enter or exit state that animates opacity. |
| [`scaleFrom`](/appearance/enter-and-exit) | function | `gesso-core` | An enter or exit state that animates scale. |
| [`slideUp`](/appearance/enter-and-exit) | function | `gesso-core` | An enter or exit state that animates a vertical offset. |
| [`spring`](/appearance/motion) | function | `gesso-core` | A spring transition, by token or by stiffness and damping. |
| [`AnimationService`](/appearance/motion) | class | `gesso-framework` | Runs the animations on the frame clock, and honours reduced motion. |

## Services

Injected with `ctx.inject`. Each one owns a capability the worker cannot reach directly.

| Name | Kind | Package | What it is |
| ---- | ---- | ------- | ---------- |
| [`ShellService`](/structure/shell-services) | class | `gesso-framework` | What the worker knows of the page (appearance, contrast, pointer, insets, window focus) and the requests it sends to it. |
| [`OverlayService`](/layout/positioning-and-overlays) | class | `gesso-framework` | Mounts a layer above the app: dialogs, menus, tooltips and toasts. |
| [`useOverlay`](/layout/positioning-and-overlays) | function | `gesso-components` | The handle for one component's overlay entry, in the nearest `OverlayScope` or the runtime's own layer. |
| [`FocusService`](/interaction/focus-and-traps) | class | `gesso-framework` | Owns focus: where it is, where tab sends it, and which trap holds it. |
| [`FindService`](/interaction/find) | class | `gesso-framework` | Searches the text in the tree, because browser find cannot see a canvas. |
| [`RouterService`](/structure/routing) | class | `gesso-framework` | The current route, and the navigation the app performs on it. |

## Routing

Typed routes, and the outlet that renders whichever one matched.

| Name | Kind | Package | What it is |
| ---- | ---- | ------- | ---------- |
| [`route`](/structure/routing) | function | `gesso-framework` | Declares one route, with its path parameters typed from the path string. |
| [`to`](/structure/routing) | function | `gesso-framework` | Builds a target for a route, refusing a missing or misspelt parameter. |
| [`RouterOutlet`](/structure/routing) | class | `gesso-framework` | Renders whichever route matched, and swaps the tree when it changes. |
| [`OutletProps`](/structure/routing) | interface | `gesso-framework` | What a layout route's component takes: `outlet`, the child route's screen to place in the layout. |

## Channels and the barrier

The typed message path between the thread that owns the data, usually the application worker, and the render worker.

| Name | Kind | Package | What it is |
| ---- | ---- | ------- | ---------- |
| [`channel`](/structure/channels-and-the-barrier) | function | `gesso-framework` | Declares a typed channel: a view the worker reads, and commands it sends. |
| [`defineChannel`](/structure/channels-and-the-barrier) | function | `gesso-framework` | The same token from one object, so the view keys and their initial values are written once. |
| [`provide`](/structure/channels-and-the-barrier) | function | `gesso-framework` | Serves a channel over a port, from the thread that owns its data. |
| [`ChannelSource`](/structure/channels-and-the-barrier) | interface | `gesso-framework` | What a provider serves: an Observable per view key, and the command and query handlers. |
| [`ChannelPort`](/structure/channels-and-the-barrier) | interface | `gesso-framework` | The message port a channel runs over. A `MessagePort` satisfies it. |
| [`serveChannels`](/recipes/loading-and-saving) | function | `gesso-framework` | Serves a set of channels from an application worker, and returns the teardown. |
| [`Patch`](/structure/channels-and-the-barrier) | type | `gesso-framework` | One change to a projected view, as it crosses the barrier. |
| [`isChannelHostMessage`](/structure/channels-and-the-barrier) | function | `gesso-framework` | Narrows a `message` event to something the host sent. |
| [`isChannelClientMessage`](/structure/channels-and-the-barrier) | function | `gesso-framework` | Narrows a `message` event to something the client sent. |

## The node graph

What an element becomes once it is mounted, as a `ref` callback, a test or a devtool receives it.

| Name | Kind | Package | What it is |
| ---- | ---- | ------- | ---------- |
| [`UiNode`](/interaction/focus-and-traps) | class | `gesso-core` | A mounted element: its properties, its layout record, and its children. |

## Semantics

The states a node declares to the accessibility mirror, and the batch that carries its changes to the shell.

| Name | Kind | Package | What it is |
| ---- | ---- | ------- | ---------- |
| [`UiSemanticsUpdate`](/reference/render-worker-protocol) | interface | `gesso-core` | A batch of semantics changes crossing to the shell in one message. |
| [`UiSemanticState`](/access/keyboard) | type | `gesso-core` | What the `states` property accepts: `checked`, `expanded`, `busy`, and the rest. |

## Input

What a pointer handler receives.

| Name | Kind | Package | What it is |
| ---- | ---- | ------- | ---------- |
| [`UiPointerEvent`](/components/menu) | class | `gesso-core` | A pointer event as it reaches a node: canvas-space `x` and `y`, buttons, modifiers and the device. |

## Media

Images, video and icons, and the resolvers that load, decode and rasterize them in the render worker.

| Name | Kind | Package | What it is |
| ---- | ---- | ------- | ---------- |
| [`UiImage`](/components/image) | type | `gesso-core` | What the `image` property holds: a decoded `ImageBitmap`. |
| [`ImageResolver`](/media/images-and-the-resolver) | interface | `gesso-core` | The contract an application implements to turn a source into a bitmap. |
| [`DefaultImageResolver`](/media/images-and-the-resolver) | class | `gesso-core` | The resolver that ships: fetch, decode, cache, and share in-flight requests. |
| [`FetchQueue`](/media/images-and-the-resolver) | class | `gesso-core` | Fetches at most so many at once, each with a time limit: what the default resolvers fetch through. |
| [`FetchTimeoutError`](/media/images-and-the-resolver) | class | `gesso-core` | The rejection of a fetch that ran past its queue's time limit. |
| [`UiVideoSurface`](/media/video) | interface | `gesso-core` | A frame source the painter draws: its identity stays the same while `frame` changes and `version` counts frames. |
| [`VideoPlayback`](/media/video) | interface | `gesso-core` | An opened video, as a resolver returns it: its surface, size, duration, frame duration and position. |
| [`VideoResolver`](/media/video) | interface | `gesso-core` | The contract for opening a video source and driving it. |
| [`IconRasterizer`](/media/icons) | class | `gesso-core` | Turns icon path data into a bitmap at the size and scale it will be drawn. |

## Components

A selection of what `gesso-components` exports, with the option types they take. [Components](/components/) lists every component.

| Name | Kind | Package | What it is |
| ---- | ---- | ------- | ---------- |
| [`Accordion`](/components/accordion) | function | `gesso-components` | Sections that expand one at a time, or several. |
| [`AccordionSection`](/components/accordion) | interface | `gesso-components` | One section: its value, its label, its content, and whether it is disabled. |
| [`Alert`](/components/alert) | function | `gesso-components` | A banner that stays on the screen, in one of the three tones. |
| [`Avatar`](/components/avatar) | function | `gesso-components` | A face, falling back to initials and then to a glyph. |
| [`Badge`](/components/badge) | function | `gesso-components` | A count or a short marker on something else, silent unless it is named. |
| [`Breadcrumb`](/components/breadcrumb) | function | `gesso-components` | The trail to where you are, whose last crumb is not a link. |
| [`BreadcrumbItem`](/components/breadcrumb) | interface | `gesso-components` | One crumb: its value and the word on it. |
| [`Button`](/components/button) | function | `gesso-components` | The themed action control: one `label` that is both the words and the name, with `variant`, `tone` and `size`. |
| [`Card`](/components/card) | function | `gesso-components` | A bordered surface with padding and an optional title, announced as a group. |
| [`Chart`](/components/chart) | function | `gesso-components` | Line, area, bar and scatter charts of plain rows, with a tooltip, keyboard access to every point and a table view. |
| [`Checkbox`](/components/checkbox) | function | `gesso-components` | A box that is checked or not, with a label, validation and an error message. |
| [`Chip`](/components/chip) | function | `gesso-components` | A pill that is on or off, for a row of filters; a toggle button that reports pressed. |
| [`CodeEditor`](/components/code-editor) | function | `gesso-components` | An editor for source code of any length, with colours, several carets, undo and wrapping. |
| [`Combobox`](/components/combobox) | function | `gesso-components` | A text field that filters a list as you type, for one value or several. |
| [`CommandPalette`](/components/command-palette) | function | `gesso-components` | Every command an application has, found by typing, with fuzzy ranking and group headings. |
| [`ContextMenus`](/components/context-menus) | function | `gesso-components` | Wraps the app root once and puts back the menus a browser opens on a right-click or the Menu key: cut, copy and paste over a field, a link's items, and a node's own menu. |
| [`DataColumn`](/components/data-table) | interface | `gesso-components` | One column: its header, its width, and how it reads a row. |
| [`DataGrid`](/components/data-grid) | function | `gesso-components` | A spreadsheet of any size: cells walked with the keyboard and edited in place, sorting, frozen rows and columns, ranges, copy and paste. |
| [`DataTable`](/components/data-table) | function | `gesso-components` | A sortable table over a row array or a `rowSource`, virtualized down the column. |
| [`DataTableSort`](/components/data-table) | interface | `gesso-components` | Which column the table is sorted by, and in which direction. |
| [`DatePicker`](/components/date-picker) | function | `gesso-components` | A calendar date chosen from a month, kept as a `YYYY-MM-DD` string. |
| [`Dialog`](/components/dialog) | function | `gesso-components` | A modal surface in the overlay layer, with focus held inside it. |
| [`Divider`](/components/divider) | function | `gesso-components` | A rule between things, horizontal or vertical. |
| [`Drawer`](/components/drawer) | function | `gesso-components` | A panel that slides in from an edge of the window, modal or beside the page. |
| [`FindBar`](/components/find-bar) | function | `gesso-components` | The search bar over `FindService`, with match count and stepping. |
| [`Icon`](/components/icon) | function | `gesso-components` | A glyph drawn from SVG path data, rasterized at the size it is drawn; decorative unless it has a `label`. |
| [`Image`](/components/image) | function | `gesso-components` | An image with a fit, a placeholder, and an error state. |
| [`KeyCap`](/components/shortcut-sheet) | function | `gesso-components` | A keyboard shortcut drawn as key caps. |
| [`LazyList`](/components/lazy-list) | function | `gesso-components` | A virtualized list that builds only the rows in the window. |
| [`Link`](/components/link) | function | `gesso-components` | Words that go somewhere, announced as a link rather than a button. |
| [`Menu`](/components/menu) | function | `gesso-components` | A menu in the overlay layer, with roving focus, submenus and an optional search field. |
| [`MenuBar`](/components/menu-bar) | function | `gesso-components` | Menu titles along a strip, one panel open at a time, with arrows that walk between menus. |
| [`MenuItem`](/components/menu) | interface | `gesso-components` | One item: its label, its shortcut, whether it is enabled. |
| [`Meter`](/components/meter) | function | `gesso-components` | A measurement inside a known range, with bands that decide its tone. |
| [`NavigationRail`](/components/navigation-rail) | function | `gesso-components` | An application's destinations down its side, the current one marked, with one tab stop. |
| [`NumberInput`](/components/number-input) | function | `gesso-components` | A numeric field with steppers, a range, and keyboard stepping. |
| [`Pagination`](/components/pagination) | function | `gesso-components` | The strip of page numbers under a paged list. |
| [`DockLayout`](/components/dock-layout) | function | `gesso-components` | Panels the reader drags beside one another, stacks as tabs and resizes, in a layout to save. |
| [`PanelGroup`](/components/panel-group) | function | `gesso-components` | Three or more resizable panels, sized in pixels, that can fold away. |
| [`Popover`](/components/popover) | function | `gesso-components` | A non-modal panel anchored to its trigger, closed by a click outside it. |
| [`ProgressBar`](/components/progress-bar) | function | `gesso-components` | Determinate or indeterminate progress. |
| [`RadioGroup`](/components/radio-group) | function | `gesso-components` | One choice from several, with arrow keys moving the selection. |
| [`RadioOption`](/components/radio-group) | interface | `gesso-components` | One option: its value, its label, whether it is enabled. |
| [`RangeSlider`](/components/range-slider) | function | `gesso-components` | A low and a high value chosen from one range with two thumbs. |
| [`RichTextEditor`](/components/rich-text-editor) | function | `gesso-components` | Markdown edited as formatted text, kept as the markdown string the app stores. |
| [`RichTextView`](/components/rich-text-view) | function | `gesso-components` | Draws markdown as formatted text, read-only. |
| [`ScrollArea`](/components/scroll-area) | function | `gesso-components` | Scrolls content taller than its box, with fades that show there is more. |
| [`SegmentedControl`](/components/segmented-control) | function | `gesso-components` | One value chosen from a few, laid out as one track of segments. |
| [`SegmentedOption`](/components/segmented-control) | interface | `gesso-components` | One segment: its value, its label and whether it can be chosen. |
| [`Select`](/components/select) | function | `gesso-components` | A listbox in the overlay layer, opened from a closed control. |
| [`SelectOption`](/components/select) | interface | `gesso-components` | One option in that list. |
| [`ShortcutSheet`](/components/shortcut-sheet) | function | `gesso-components` | Every live keyboard shortcut, listed from the shortcut registry with a filter. |
| [`Skeleton`](/components/skeleton) | function | `gesso-components` | A stand-in holding the box of content that has not arrived, shimmering if asked. |
| [`SkeletonText`](/components/skeleton) | function | `gesso-components` | A run of stand-in lines, the last one short, for a paragraph still loading. |
| [`Slider`](/components/slider) | function | `gesso-components` | A value in a range, dragged or stepped. |
| [`Spinner`](/components/spinner) | function | `gesso-components` | A busy indicator, driven by the frame clock. |
| [`SplitPane`](/components/split-pane) | function | `gesso-components` | Two panes and a draggable divider between them. |
| [`StatusBar`](/components/status-bar) | function | `gesso-components` | Counts, progress and controls in a line along the bottom of an app window. |
| [`Switch`](/components/switch) | function | `gesso-components` | An on or off control, with the thumb at one end of the track. |
| [`TabBar`](/components/tab-bar) | function | `gesso-components` | The documents an application has open, as tabs the person closes, reorders, renames and adds to. |
| [`TabDefinition`](/components/tabs) | interface | `gesso-components` | One tab in the strip: its value, its label, and whether it is disabled. |
| [`Tabs`](/components/tabs) | function | `gesso-components` | A tab strip and its panel, with arrow keys moving between tabs. |
| [`TextArea`](/components/text-input) | function | `gesso-components` | The same field over several lines. |
| [`TextInput`](/components/text-input) | function | `gesso-components` | A single-line field with selection, an IME path, and a caret. |
| [`Toast`](/components/toast) | function | `gesso-components` | A transient message in the overlay layer, announced to the mirror. |
| [`Toolbar`](/components/toolbar) | function | `gesso-components` | A row of controls with one tab stop and roving focus inside. |
| [`Tooltip`](/components/tooltip) | function | `gesso-components` | Wraps its trigger and shows a label beside it after a pause. Prefer the `tooltip` modifier. |
| [`Tour`](/components/tour) | function | `gesso-components` | A guided walk through a screen that dims everything but one element and explains it in a card. |
| [`Tree`](/components/tree) | function | `gesso-components` | A virtualized disclosure tree with levels, expansion and selection. |
| [`TreeNode`](/components/tree) | interface | `gesso-components` | One node: its key, its label, its children. |
| [`UnitField`](/components/inspector) | function | `gesso-components` | A number with a unit, typed, stepped or scrubbed, with a mixed state for a selection whose values differ. |
| [`Video`](/components/video) | function | `gesso-components` | A video surface with controls, drawn into the canvas like anything else. |
| [`VideoPlayer`](/components/video-player) | function | `gesso-components` | A clip someone chooses to watch, with a transport that stays up and captions under the picture. |
| [`Viewport`](/components/viewport) | function | `gesso-components` | Pans and zooms a surface larger than its box, while what is on it stays pressable. |

## Testing

Rendering a tree in node and querying it through the semantics it publishes.

| Name | Kind | Package | What it is |
| ---- | ---- | ------- | ---------- |
| [`renderTest`](/guide/testing) | function | `gesso-testing` | Renders a tree in node, with a canvas double, and returns queries over it. |

## Devtools

Panels mounted on the shell thread, beside the canvas rather than inside it.

| Name | Kind | Package | What it is |
| ---- | ---- | ------- | ---------- |
| [`createActionLog`](/tooling/the-action-log) | function | `gesso-devtools` | Records every command a view sent over a channel and every patch that came back, on one timeline you can rewind. |
| [`mountActionLogPanel`](/tooling/the-action-log) | function | `gesso-devtools` | Mounts that log as a panel beside the canvas. |
| [`mountNodeInspector`](/tooling/inspecting-a-node) | function | `gesso-devtools` | Mounts the inspector: pick a node, read its resolved properties. |
| [`mountFrameProfiler`](/tooling/frames-and-phases) | function | `gesso-devtools` | Mounts the frame timeline, phase by phase. |
| [`mountErrorOverlay`](/tooling/devtools) | function | `gesso-devtools` | Shows an error from the worker over the canvas, with its stack. |
| [`mountDevtools`](/tooling/the-devtools-panel) | function | `gesso-devtools` | Puts the devtools panel in the page, behind a button and a key. The Vite plugin calls it for you. |
| [`connectDevtools`](/tooling/the-devtools-panel) | function | `gesso-devtools` | Registers the app with the page so the Chrome extension, or a panel of your own, finds it. |
| [`mountDevtoolsPanel`](/tooling/the-devtools-panel) | function | `gesso-devtools` | Mounts the panel itself, over a port, anywhere in a page. |

## How this page is made

Do not edit this page. `pnpm docs:reference` generates it from the committed API reports in `packages/*/api/`. Those reports list everything the packages export, several hundred names, and most of them are machinery that an application never types. So the names on this page are chosen by hand in `apps/docs/src/reference/author-surface.ts`, starting from every name that the pages and examples on this site import. If a name you use is missing, add it to that file, with a link to a page that names it.

The generator fails if a name is not in its package's API report, if a link does not go to a page on this site, or if that page never names the entry in code: an inline code span, a code block, or a snippet it quotes. A name that no page teaches is left off until one does. **Kind** is how the API report declares the name, so `class` and `interface` come from the report. The descriptions are written by hand, in the same file.

## Next

The [properties](/reference/properties) page is the other generated one: every property a node can hold, with its default and what changing it invalidates.
