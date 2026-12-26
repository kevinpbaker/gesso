/**
 * Hand-written notes for the property registry.
 *
 * `packages/core/src/properties/UiProperty.ts` is the source of truth
 * for what a property is called, what it defaults to, whether it
 * inherits, and what changing it invalidates. `pnpm docs:reference`
 * reads all four straight off the registry at runtime, so none of that
 * can be wrong here.
 *
 * What the registry does not carry is a sentence a reader can use. Most
 * properties have no doc comment at all, and the ones that do have a
 * comment written for someone changing the code: `zIndex` spends a
 * paragraph on why it invalidates layout rather than paint, which is
 * the right thing to tell a maintainer and the wrong thing to put in a
 * table cell. So the prose is written here instead, once, by hand.
 *
 * The generator prefers a note from this file. Where there is none it
 * falls back to the first sentence of the doc comment, and refuses to
 * generate at all if that sentence is missing, longer than
 * `MAX_TSDOC_SUMMARY`, or contains an em dash. A property added to the
 * registry therefore either arrives with a short clean summary or stops
 * `pnpm docs:reference:check` until somebody writes it one.
 *
 * `defaultValue` is an override for the rendered default, not for the
 * real one. It exists for the handful of values that serialise badly:
 * the default `color` is an object with four channels in it, and
 * `black` is what a reader needs to know.
 *
 * `group` decides which table the property lands in, and every group
 * must be a title in `PROPERTY_GROUPS`. Within a group the order is the
 * registry order, so it is the source that decides it.
 */

/** The longest doc-comment summary the generator will accept unedited. */
export const MAX_TSDOC_SUMMARY = 160;

/** One property's worth of hand-written documentation. */
export interface PropertyNote {
  /** The table it appears in; must be a title in `PROPERTY_GROUPS`. */
  readonly group: string;
  /** One short line saying what the property does. */
  readonly note?: string;
  /** Overrides the rendered default where the real value reads badly. */
  readonly defaultValue?: string;
}

/** A heading on the generated page, in the order the page reads. */
export interface PropertyGroup {
  readonly title: string;
  readonly blurb: string;
}

export const PROPERTY_GROUPS: readonly PropertyGroup[] = [
  {
    title: 'Size',
    blurb:
      'What a box asks for. Nothing here is a promise: a min or a max, a parent, or the content can all overrule it.'
  },
  {
    title: 'Spacing',
    blurb: 'Space inside the box, space outside it, and space between children.'
  },
  {
    title: 'Flex',
    blurb: 'How a row or a column arranges its children, and how a child answers back.'
  },
  {
    title: 'Grid',
    blurb: 'Track definitions on the container, placement on the item.'
  },
  {
    title: 'Position',
    blurb: 'Taking a box out of flow, and putting it somewhere specific instead.'
  },
  {
    title: 'Overflow and scrolling',
    blurb: 'Clipping, scroll containers, and what a wheel does when it reaches the end.'
  },
  {
    title: 'Paint',
    blurb: 'Fills, borders, shadows and everything else that changes pixels without changing boxes.'
  },
  {
    title: 'Text',
    blurb: 'The text style properties are the inherited ones. Set them on a container and everything below reads them.'
  },
  {
    title: 'Editing',
    blurb: 'The properties an editable node adds. Set by `TextInput` and `TextArea`; usable directly.'
  },
  {
    title: 'Interaction',
    blurb: 'Whether a node can be hit, focused, selected, or used at all.'
  },
  {
    title: 'Semantics',
    blurb: 'What the node publishes to the accessibility mirror, since a canvas has no DOM to read.'
  },
  {
    title: 'Media',
    blurb: 'Bitmaps and video frames, both resolved on the shell thread and drawn inside the box.'
  },
  {
    title: 'Virtualization',
    blurb: 'What a virtualized container writes on its rows so the runtime can reason about the ones it cannot see.'
  },
  {
    title: 'Environment',
    blurb: 'Values provided at one node and inherited by everything under it.'
  }
] as const;

export const PROPERTY_NOTES: Readonly<Record<string, PropertyNote>> = {
  // Size
  width: { group: 'Size', note: 'Requested width, as a number of pixels or a length.' },
  height: { group: 'Size', note: 'Requested height, as a number of pixels or a length.' },
  minWidth: { group: 'Size', note: 'Floor on the width, applied after everything else has had its say.' },
  maxWidth: { group: 'Size', note: 'Ceiling on the width. Beats `width`, loses to `minWidth`.' },
  minHeight: { group: 'Size', note: 'Floor on the height.' },
  maxHeight: { group: 'Size', note: 'Ceiling on the height.' },
  aspectRatio: {
    group: 'Size',
    note: 'Width divided by height, as CSS `aspect-ratio`. Fills in whichever of the two is not otherwise decided, before the children are laid out: a box `width={160} aspectRatio={16 / 9}` is 90 high, and a child at `percent(100)` height or with `flex` fills those 90. `Image` and the other controls take it too.'
  },

  // Spacing
  padding: { group: 'Spacing', note: 'Space inside the border on all four sides. A number, never a tuple.' },
  paddingX: { group: 'Spacing', note: 'Space inside the border, left and right. The idiom, over a pair of sides.' },
  paddingY: { group: 'Spacing', note: 'Space inside the border, top and bottom. The idiom, over a pair of sides.' },
  paddingTop: { group: 'Spacing', note: 'Overrides `paddingY` on the top edge. For one edge, not for an axis.' },
  paddingRight: { group: 'Spacing', note: 'Overrides `paddingX` on the right edge. For one edge, not for an axis.' },
  paddingBottom: { group: 'Spacing', note: 'Overrides `paddingY` on the bottom edge. For one edge, not for an axis.' },
  paddingLeft: { group: 'Spacing', note: 'Overrides `paddingX` on the left edge. For one edge, not for an axis.' },
  paddingStart: {
    group: 'Spacing',
    note: 'Space inside the border on the edge the reading starts at. The idiom for one horizontal edge.'
  },
  paddingEnd: {
    group: 'Spacing',
    note: 'Space inside the border on the edge the reading ends at. The idiom for one horizontal edge.'
  },
  margin: { group: 'Spacing', note: 'Space outside the box on all four sides. Margins do not collapse.' },
  marginX: { group: 'Spacing', note: 'Space outside the box, left and right. The idiom, over a pair of sides.' },
  marginY: { group: 'Spacing', note: 'Space outside the box, top and bottom. The idiom, over a pair of sides.' },
  marginTop: { group: 'Spacing', note: 'Overrides `marginY` on the top edge. For one edge, not for an axis.' },
  marginRight: { group: 'Spacing', note: 'Overrides `marginX` on the right edge. For one edge, not for an axis.' },
  marginBottom: { group: 'Spacing', note: 'Overrides `marginY` on the bottom edge. For one edge, not for an axis.' },
  marginLeft: { group: 'Spacing', note: 'Overrides `marginX` on the left edge. For one edge, not for an axis.' },
  marginStart: {
    group: 'Spacing',
    note: 'Space outside the box on the edge the reading starts at. The idiom for one horizontal edge.'
  },
  marginEnd: {
    group: 'Spacing',
    note: 'Space outside the box on the edge the reading ends at. The idiom for one horizontal edge.'
  },
  gap: { group: 'Spacing', note: 'Space between children, on both axes.' },
  rowGap: { group: 'Spacing', note: 'Overrides `gap` between rows.' },
  columnGap: { group: 'Spacing', note: 'Overrides `gap` between columns.' },

  // Custom layout
  layout: {
    group: 'Flex',
    note: "A layout the application wrote itself, which measures and places this node's children."
  },
  layoutData: { group: 'Flex', note: 'A value carried to the custom layout that arranges this node.' },

  // Flex
  flex: { group: 'Flex', note: 'The CSS shorthand: `flex={n}` is grow n, shrink 1, basis 0.' },
  flexWrap: { group: 'Flex', note: 'Whether children that do not fit start a new line.' },
  alignContent: {
    group: 'Flex',
    note: 'How a wrapping container distributes its lines on the cross axis, and a grid its row tracks.'
  },
  flexGrow: { group: 'Flex', note: 'Share of the space left over that this child takes.' },
  flexShrink: { group: 'Flex', note: 'Share of any shortfall this child gives up. Defaults to 1 in a flex container.' },
  flexBasis: { group: 'Flex', note: 'The size grow and shrink start from, before either applies.' },
  x: {
    group: 'Flex',
    note: 'Alignment of children along the x axis. Axis-relative, so it does not flip with direction.'
  },
  y: {
    group: 'Flex',
    note: 'Alignment of children along the y axis. Axis-relative, so it does not flip with direction.'
  },
  selfX: { group: 'Flex', note: 'One child overriding the x alignment its parent set.' },
  selfY: { group: 'Flex', note: 'One child overriding the y alignment its parent set.' },
  baseline: {
    group: 'Flex',
    note: 'The baseline a node declares, in pixels from its top, for content the layout cannot read one from, as a painted figure or math. A row aligned on baselines lines it up with the text beside it.'
  },
  direction: { group: 'Flex', note: 'Which way a flex or scroll container runs.' },

  // Grid
  columns: { group: 'Grid', note: 'The column tracks, as a list of sizes.' },
  rows: { group: 'Grid', note: 'The row tracks, as a list of sizes.' },
  autoColumns: { group: 'Grid', note: 'Size for columns the grid creates beyond the declared ones.' },
  autoRows: { group: 'Grid', note: 'Size for rows the grid creates beyond the declared ones.' },
  subgrid: {
    group: 'Grid',
    note: 'A nested grid taking its column tracks from the span it occupies in its parent. Column axis only.'
  },
  autoFlow: { group: 'Grid', note: 'Which axis unplaced items fill first.' },
  justifyContent: { group: 'Grid', note: 'How the column tracks are distributed when they do not fill the container.' },
  column: { group: 'Grid', note: 'The column line this item starts at, counting from 1.' },
  columnSpan: { group: 'Grid', note: 'How many columns the item covers.' },
  row: { group: 'Grid', note: 'The row line this item starts at, counting from 1.' },
  rowSpan: { group: 'Grid', note: 'How many rows the item covers.' },

  // Position
  position: {
    group: 'Position',
    note: 'One of `static`, `relative`, `absolute`, `sticky`. Anything but `static` makes a containing block.'
  },
  top: { group: 'Position', note: 'Offset from the top edge of the containing block.' },
  right: { group: 'Position', note: 'Offset from the right edge.' },
  bottom: { group: 'Position', note: 'Offset from the bottom edge.' },
  left: { group: 'Position', note: 'Offset from the left edge.' },
  zIndex: { group: 'Position', note: 'Paint and hit-test order among siblings; higher paints later and is hit first.' },
  lift: {
    group: 'Position',
    note: 'Paints this node above the tree and outside every clip its ancestors impose, keeping their transforms and scrolling. For a shared element morphing into something that clips; see `sharedElement`.'
  },
  liftBoundary: {
    group: 'Position',
    note: 'How far a lifted descendant rises: to the end of this node rather than the end of the frame. `Presence` marks every layer with it, so a lift is held to its own screen.'
  },
  anchor: {
    group: 'Position',
    note: 'The node an absolute box is placed beside. Flips and shifts to stay inside its containing block.'
  },
  anchorPoint: {
    group: 'Position',
    note: 'A point an absolute box is placed beside, for a menu opened where the pointer is. Flips and shifts as `anchor` does, so a point near an edge opens back towards the screen rather than off it.'
  },
  anchorRect: {
    group: 'Position',
    note: "A rectangle in the anchor's own coordinates to sit beside instead of the whole anchor, such as one character in a field. Flips, shifts and follows the anchor as `anchor` does."
  },
  placement: { group: 'Position', note: 'Which side of the anchor to sit on, and how to align along it.' },
  anchorOffset: { group: 'Position', note: 'Gap between the anchor and the anchored box.' },
  anchorAlignOffset: {
    group: 'Position',
    note: "Moves the anchored box along the anchor's edge from where `placement` lines it up: in from a `-start` or `-end` edge, out past it when negative."
  },
  placementFallbacks: {
    group: 'Position',
    note: 'Other placements to try, in order, when the box does not fit whole on the side `placement` names.'
  },
  anchorWidth: {
    group: 'Position',
    note: 'Lays the anchored box out exactly as wide as its anchor, as a dropdown under its field.'
  },
  inset: { group: 'Position', note: 'Shorthand for top, right, bottom and left at once.' },

  // Overflow and scrolling
  overflow: {
    group: 'Overflow and scrolling',
    note: '`visible`, `hidden`, or `scroll` and `auto`, which make the box a scroll container.'
  },
  scrollbars: {
    group: 'Overflow and scrolling',
    note: "`auto` (what `unset` means) shows a scroll container's overlay scrollbars while it scrolls; `none` never shows them, for a container scrolled by something else."
  },
  scrollX: { group: 'Overflow and scrolling', note: 'Current horizontal scroll offset. Readable and writable.' },
  scrollY: { group: 'Overflow and scrolling', note: 'Current vertical scroll offset. Readable and writable.' },
  scrollWith: {
    group: 'Overflow and scrolling',
    note: 'Another node whose scroll offset this container takes, in the same frame. A gutter beside a field.'
  },
  scrollWithAxis: {
    group: 'Overflow and scrolling',
    note: 'Which axes `scrollWith` follows: `both` (what `unset` means), `x` or `y`.'
  },
  scrollBehavior: {
    group: 'Overflow and scrolling',
    note: 'Whether a wheel moves this container at once or animates it. Read by input, not by layout.'
  },
  overscrollBehavior: {
    group: 'Overflow and scrolling',
    note: 'What happens to a wheel delta this node cannot use: chain it to an ancestor, or keep it.'
  },
  scrollSnapType: {
    group: 'Overflow and scrolling',
    note: "Makes a scroll container glide to the nearest snap point when a scroll ends: always (`'mandatory'`) or only when one is near (`'proximity'`)."
  },
  scrollSnapAlign: {
    group: 'Overflow and scrolling',
    note: 'Makes the node a snap point of the snapping container above it, at its start, centre or end.'
  },
  overflowAnchor: {
    group: 'Overflow and scrolling',
    note: '`none` on the focused node, a node above it or its scroll container: a layout that moves it does not scroll to hold it still.'
  },

  // Paint
  backgroundColor: { group: 'Paint', note: 'Fill behind the content. Takes a theme token as well as a colour.' },
  backgroundGradient: {
    group: 'Paint',
    note: 'A gradient over the background colour and under the image. Built with `linearGradient` or `radialGradient`. A numeric stop offset is a pixel length along the ramp, not a fraction of it; a fraction is `percent(45)`, and a gradient whose numeric offsets all lie within 0 to 1 is refused.'
  },
  borderColor: {
    group: 'Paint',
    note: 'Colour of the border, drawn inside the box, on all four sides. Set it with `borderWidth`: left unset, Canvas2D draws the border black and WebGPU draws none. A colour per side, or a border on one side only (CSS `border-bottom-color`), is the `borders()` modifier.'
  },
  borderStyle: {
    group: 'Paint',
    note: 'How the border is drawn: `solid`, or `dashed` as CSS `border-style`. One edge dashed or dotted (CSS `border-bottom: 1px dotted`) is the `borders()` modifier with `style`.'
  },
  borderWidth: {
    group: 'Paint',
    note: 'Thickness of that border, in pixels, on all four sides. Paint alone: children are laid out over it, unless `reserveBorder` is set. A border on one side, or of another width or colour per side (CSS `border-bottom`, a table rule), is the `borders()` modifier, which also dashes or dots an edge.'
  },
  reserveBorder: {
    group: 'Spacing',
    note: 'The border takes room, as a CSS border does: content is laid out `borderWidth` in from each side, on top of the padding. The edges the `borders()` modifier draws take room too, each on its own side, as CSS `border-bottom` does: a header cell with its own background then stands above the rule instead of painting over it.'
  },
  borderEdges: {
    group: 'Spacing',
    note: 'The width of each edge `borders()` draws, written by the modifier, not by hand: what `reserveBorder` lays the content in from. A side without one takes `borderWidth`.'
  },
  borderRadius: {
    group: 'Paint',
    note: 'Corner rounding: one number, four, or a name in the theme\'s shape scale (`borderRadius="medium"`), resolved at paint against the theme the element is under. Clips the background, the image and `overflow: hidden`.',
    defaultValue: 'no rounding'
  },
  boxShadows: {
    group: 'Paint',
    note: 'CSS `box-shadow`s: outside the box, or inside it with `inset`, following its corner radius. The first is on top. A colour may be a palette name, and the whole may be a size on the theme\'s shadow scale (`boxShadows="medium"`), resolved against the theme the element is under. Painted outside the node\'s own clip, and a node is culled only once its shadows are off screen too.',
    defaultValue: 'none'
  },
  opacity: { group: 'Paint', note: 'Applies to the whole subtree, not just this node.' },
  visible: { group: 'Paint', note: 'Hides the box and its subtree without taking it out of layout.' },
  transform: {
    group: 'Paint',
    note: 'Translation, scale and rotation applied at paint time. Layout does not see it. It turns and scales about `x`, `y` plus `originX` and `originY` shares of the size: `{ originX: 0.5, originY: 0.5 }` is the middle at any size.'
  },
  rasterize: {
    group: 'Paint',
    note: 'Keeps the subtree as pixels and copies them while only what is above it moves or scales, as a camera does. Canvas2D only; drawn again when anything in it changes. In a `surfaceContent` the page shows it as a layer of its own, under the opacity and clip of the boxes above it; a rounded corner above it clips it as a rectangle.'
  },
  holdUnseen: {
    group: 'Paint',
    note: 'Holds the subtree as it last was while it is out of view, or with `belowScale` drawn smaller than that share of its size: changes inside wait, and it catches up the frame it can be read again. For a board of many live screens.'
  },
  keepPicture: {
    group: 'Paint',
    note: 'On a `rasterize` subtree: shows its last picture and keeps its size, so its children can be unmounted and the memory they hold let go. Stretched under a zoom and not sharpened; turn it off to draw it again.'
  },
  pictureListener: {
    group: 'Paint',
    note: 'On a `rasterize` subtree: told `current` when its kept pixels show it as it is now, `outdated` when they stop, and `gone` when nothing is kept. Wait for `current` before `keepPicture` unmounts the children. Canvas2D only.'
  },
  paint: {
    group: 'Paint',
    note: 'A painter given a drawing surface, the resolved box and the scale it is drawn at (the device pixel ratio times any zoom above it), with the inputs it reads. Repainted when those change and not otherwise; under a zoom that is still moving, the last picture is stretched until the zoom holds.'
  },
  path: { group: 'Paint', note: 'A static vector shape, with its own fill rule, stroke, dash, caps and joins.' },
  clipPath: { group: 'Paint', note: 'Clips this node to a path, in the same vocabulary `path` takes.' },
  blur: { group: 'Paint', note: "Blurs a painted node's own picture, in pixels. Not a backdrop blur." },
  grayscale: {
    group: 'Paint',
    note: 'Takes the colour out of the node and its subtree: 1 is wholly grey, 0 leaves it as it is.'
  },
  backdropBlur: {
    group: 'Paint',
    note: 'Blurs what is drawn behind the node, inside its box, in pixels: `backdrop-filter: blur()`. Both renderers draw it.'
  },

  // Text
  color: {
    group: 'Text',
    note: 'Text colour. Inherited by text that sets none, unless a nearer `textStyle` provides its own, and a theme token resolves against the theme where the text is painted.',
    defaultValue: 'black'
  },
  fontFamily: { group: 'Text', note: 'Font stack, as a CSS family list.' },
  fontSize: { group: 'Text', note: 'Size in pixels.' },
  fontWeight: { group: 'Text', note: 'A number, a numeric string, or a CSS keyword.' },
  lineHeight: {
    group: 'Text',
    note: "Line box height in pixels, or 'normal': the font's own ascent, descent and declared line gap, as CSS line-height: normal. The default is the body line, 20 on 14; a node that sets its own fontSize alone gets 1.2 times it, and so does the text below it, unless the line it inherits is 'normal'."
  },
  letterSpacing: { group: 'Text', note: 'Extra space between characters, in pixels.' },
  textAlign: { group: 'Text', note: 'How lines sit within the text box.' },
  textDirection: { group: 'Text', note: 'Base direction for bidirectional text.' },
  verticalAlign: { group: 'Text', note: 'How a text run sits against the baseline of its line.' },
  textWrap: {
    group: 'Text',
    note: 'How text breaks into lines. `word` (what `unset` means) breaks where Chrome does by default; `none` never breaks (`white-space: nowrap`); `char` breaks between any two characters (`word-break: break-all`); `break-word` and `anywhere` break a word only when it is too wide for its line alone (`overflow-wrap: break-word` or `anywhere`; `word-wrap: break-word` is `break-word`, `word-break: break-word` is `anywhere`).'
  },
  maxLines: { group: 'Text', note: 'Lines kept before the rest is dropped. Pairs with `textOverflow`.' },
  textOverflow: {
    group: 'Text',
    note: 'What happens to a line that does not fit its box: `clip` cuts it at the edge, `ellipsis` ends it in "…". Left out, it runs on past the box.'
  },
  wordSpacing: { group: 'Text', note: 'Extra space after each space, as CSS `word-spacing`. Set on the text itself.' },
  tabSize: {
    group: 'Text',
    note: "How far apart the tab stops are, in spaces of the text's font, as CSS `tab-size`. Set on the text itself.",
    defaultValue: '8'
  },
  hyphens: {
    group: 'Text',
    note: 'Whether a word that does not fit its line is broken with a hyphen, as CSS `hyphens`: `manual` at the soft hyphens (U+00AD) in the text, `auto` also by the rules of its language (`useHyphenation`), `none` at neither. Set on the text itself.',
    defaultValue: "'manual'"
  },
  fitText: {
    group: 'Text',
    note: 'Shrinks the font size a step at a time until the box is within `maxWidth` and `maxHeight`. Texts with one `group` take the smallest size any of them shrank to.'
  },
  fitTextScope: {
    group: 'Text',
    note: 'The texts below share their `fitText` groups only with each other: one card, one frame.'
  },
  text: { group: 'Text', note: 'The string a text node draws. Changing it remeasures and relayouts.' },
  fontStyle: { group: 'Text', note: 'Upright or sloped: `normal`, `italic` or `oblique`.' },
  fontStretch: { group: 'Text', note: "The width axis, as CSS keywords. Reaches a variable font's `wdth`." },
  fontVariant: { group: 'Text', note: 'The one variant a canvas font string carries: `normal` or `small-caps`.' },
  fontVariantNumeric: {
    group: 'Text',
    note: "`tabular-nums` turns on the font's `tnum`, so digits share one width. Declared families only."
  },
  fontKerning: { group: 'Text', note: "Whether the shaper applies the font's kerning pairs." },
  textDecoration: {
    group: 'Text',
    note: 'Lines drawn with the text: `underline`, `line-through`, or both. Paint only.'
  },
  textDecorationStyle: {
    group: 'Text',
    note: 'How the decoration lines are drawn: `solid`, `wavy`, `dotted` or `dashed`. Paint only.'
  },
  textDecorationColor: {
    group: 'Text',
    note: "The decoration lines' colour, a theme token or a colour; unset, the text's. Paint only."
  },
  textShadows: {
    group: 'Text',
    note: "CSS `text-shadow`s: the glyphs and their decorations moved by the offset, blurred and filled in the shadow's colour, under the text, the first on top. A shadow's alpha is its colour's alone. Inherited, as in CSS. Paint only.",
    defaultValue: 'none'
  },
  lang: {
    group: 'Text',
    note: "The text's language, a BCP 47 tag; unset is the page's. Picks per-language glyph forms where the canvas can, and reaches the editing field and the semantics mirror."
  },
  spans: {
    group: 'Text',
    note: 'The paragraph as runs of `{ text, style }` instead of one string. Set instead of `text`: the runs concatenated are the text, so offsets mean the same thing either way.'
  },

  // Editing
  value: {
    group: 'Editing',
    note: 'The text of an editable node. Write the reported value back to get a controlled field.'
  },
  placeholder: { group: 'Editing', note: 'Shown while the value is empty.' },
  multiline: {
    group: 'Editing',
    note: 'Whether Enter inserts a newline and the text wraps. Off, the text and placeholder stay on one line, as an input does.'
  },
  readOnly: { group: 'Editing', note: 'Selectable and focusable, but not editable.' },
  secret: {
    group: 'Editing',
    note: 'A password field: drawn as bullets, copies nothing, and is edited through a password input. Single-line.'
  },
  inputMode: {
    group: 'Editing',
    note: 'Which keyboard a phone shows, as HTML `inputmode` names them: `numeric`, `decimal`, `email`, `tel`, `url`, `search`, `text` (the full keyboard, as when unset) or `none`.'
  },
  spellCheck: {
    group: 'Editing',
    note: 'Whether the browser checks spelling and marks the misspelled words of the field being edited. Off by default.'
  },
  caretColor: { group: 'Editing', note: 'Colour of the caret. Falls back to the text colour.' },
  selectionColor: { group: 'Editing', note: 'Fill behind selected text.' },
  matchColor: { group: 'Editing', note: 'Fill behind a find match.' },
  placeholderColor: { group: 'Editing', note: 'Colour of the placeholder text.' },
  editor: { group: 'Editing', note: 'The editable text model backing this node, when the app supplies its own.' },

  // Interaction
  cursor: {
    group: 'Interaction',
    note: 'CSS cursor shown over this node. Resolved on hover and applied to the canvas by the shell.'
  },
  selectable: {
    group: 'Interaction',
    note: 'Whether the pointer may select text in this subtree. Read up the ancestor chain, like `user-select`.'
  },
  editingGroup: {
    group: 'Interaction',
    note: 'Makes the editables inside select as one, with edits over a selection across them going to `onEdit`. See text editing.'
  },
  textInput: {
    group: 'Interaction',
    note: 'Makes the node a surface that keeps its own text: typed text, IME composition and the clipboard reach it as events through the editing proxy. See text editing.'
  },
  pointerEvents: {
    group: 'Interaction',
    note: 'Whether the node takes pointer input, or lets it through to what is behind.'
  },
  surface: {
    group: 'Paint',
    note: 'Hands the box to the page as a surface with this id, which the page pans and zooms itself: a camera move never waits for the render worker.'
  },
  surfaceContent: {
    group: 'Paint',
    note: "The child of a `surface` that the page's camera moves; it lays out in surface units."
  },
  pageMotion: {
    group: 'Paint',
    note: "False keeps this node's motion, and the motion of everything in it, on the render worker, where by default the page plays it on its own frame."
  },
  pageScrollDefault: {
    group: 'Paint',
    note: 'False keeps the scroll views built under this node scrolled by the render worker, unless one sets `pageScroll` itself or a nearer node says otherwise. Unset, `pageScrollByDefault` decides (on).'
  },
  staged: {
    group: 'Paint',
    note: 'True builds a large subtree over several tasks, 8 ms at a time, and draws none of it until all of it is built. Lazy list items and `EmbeddedScreen` are staged.'
  },
  surfaceLive: {
    group: 'Paint',
    note: 'In a `surfaceContent`: drawn over the surface rather than into its tiles, for what answers the pointer at once, such as an outline.'
  },
  surfaceHover: {
    group: 'Interaction',
    note: 'In a `surfaceContent`: the page outlines the box under the pointer itself, on the frame the pointer moves.'
  },
  surfaceHoverOverlay: {
    group: 'Interaction',
    note: "On a `surfaceLive` subtree that follows the hover: left out while the page's own outline is newer."
  },
  touchEmulation: {
    group: 'Interaction',
    note: 'Takes a mouse over the subtree as a finger: no hover without a press, hover dropped when it lifts, as a browser device mode does.'
  },
  focusable: { group: 'Interaction', note: 'Whether focus can land here at all, by tab, by click or by `focus()`.' },
  tabStop: {
    group: 'Interaction',
    note: 'Whether Tab stops here. `false` keeps a focusable container out of the cycle, as `tabindex="-1"` does.'
  },
  disabled: { group: 'Interaction', note: 'Blocks input and publishes the disabled state to the mirror.' },
  inert: {
    group: 'Interaction',
    note: 'Puts the node and its subtree out of reach, as HTML `inert`: no presses, no focus, nothing for a screen reader. Drawn as before.'
  },
  hitTestable: { group: 'Interaction', note: 'Whether hit testing considers this node at all.' },
  hitSlop: {
    group: 'Interaction',
    note: 'Grows the area that takes a press past the box, by one number or per side, without changing the layout.'
  },
  visualState: {
    group: 'Interaction',
    note: 'The pointer states `interactive` publishes, hovered and pressed. No renderer paints from it: give `interactive` its `hovered` and `pressed` values to change how a state looks.',
    defaultValue: 'normal'
  },

  // Semantics
  role: {
    group: 'Semantics',
    note: 'What the node is, as far as assistive technology is concerned. Validated on write.'
  },
  label: { group: 'Semantics', note: 'The accessible name.' },
  description: { group: 'Semantics', note: 'Longer detail, read after the name.' },
  live: { group: 'Semantics', note: 'A live region: polite or assertive. Its text is announced when it changes.' },
  states: { group: 'Semantics', note: 'Checked, expanded, busy, and the rest. Validated on write.' },
  valueNow: { group: 'Semantics', note: 'Current value of a range widget.' },
  valueMin: { group: 'Semantics', note: 'Lowest value that range accepts.' },
  valueMax: { group: 'Semantics', note: 'Highest value that range accepts.' },
  valueText: { group: 'Semantics', note: 'A human reading of the value, where the number alone would not do.' },
  posInSet: { group: 'Semantics', note: 'Which item in a set this is, counting from 1.' },
  setSize: { group: 'Semantics', note: 'How many items the set holds, including any not built yet.' },
  level: {
    group: 'Semantics',
    note: 'How deep a tree item sits, 1 for a root. A tree is a flat list of rows, so nothing else carries this.'
  },
  rowIndex: {
    group: 'Semantics',
    note: "A row's place among all its grid's rows, counting from 1 and counting the ones not mounted. Set on the row."
  },
  columnIndex: {
    group: 'Semantics',
    note: "A cell's place among all its grid's columns, counting from 1 and counting the ones not mounted."
  },
  rowCount: { group: 'Semantics', note: 'How many rows a grid or table holds in all, or -1 when not known.' },
  columnCount: { group: 'Semantics', note: 'How many columns a grid or table holds in all, or -1 when not known.' },
  activeDescendant: {
    group: 'Semantics',
    note: "The node that's active while this one keeps focus, such as a combobox's highlighted option. Read as if it had focus."
  },
  controls: {
    group: 'Semantics',
    note: "The node this one shows or changes, such as the list a combobox's field has open."
  },
  autocomplete: {
    group: 'Semantics',
    note: 'What a field offers as it is typed into: `list`, `inline` or `both`.'
  },
  agentConfirm: {
    group: 'Semantics',
    note: "An AI agent's press, typing or key on this control, or anything inside it, is put to the person first: a string is the question, `true` asks one written from the control's name, `false` lets a control inside a marked one through. See [the screen tools act as the person](/structure/agents-and-mcp#the-screen-tools-act-as-the-person)."
  },
  orientation: {
    group: 'Semantics',
    note: 'Which way a tablist, toolbar, list or separator runs, when not the way its role assumes: a column of tabs is `vertical`.'
  },

  // Media
  image: { group: 'Media', note: 'A decoded bitmap drawn inside the box, clipped by `borderRadius`.' },
  video: { group: 'Media', note: 'A video surface drawn where an image would be, under the same fit and clip.' },
  objectFit: { group: 'Media', note: 'How that bitmap or surface fills the box: `fill`, `cover`, `contain`, `none`.' },
  objectPosition: {
    group: 'Media',
    note: 'Where the picture sits in the room `objectFit` leaves or cuts off, as CSS `object-position`: `{ x, y }`, each 0 at the start, 0.5 in the middle, 1 at the end.'
  },
  src: {
    group: 'Media',
    note: 'The URL an `Image` loaded its picture from, for tools that read the tree; nothing draws it.'
  },
  srcFailed: {
    group: 'Media',
    note: 'Each URL an `Image` tried and what it failed with, when none loaded. For tools; nothing draws it.'
  },

  // Virtualization
  virtualIndex: { group: 'Virtualization', note: 'Which item in the full list this mounted row is.' },
  virtualLead: { group: 'Virtualization', note: 'Space standing in for the rows above the window.' },
  virtualWindow: {
    group: 'Virtualization',
    note: 'The range currently built, and the estimate for everything outside it.'
  },
  virtualSheet: {
    group: 'Virtualization',
    note: 'Marks the surface a `LazySheet` windows on both axes, and carries the geometry it was given.'
  },

  // Environment
  theme: { group: 'Environment', note: 'Provides a palette and a type scale to this subtree.' },
  pointer: {
    group: 'Environment',
    note: 'Says this subtree is used with a finger (coarse) or a mouse (fine), over the device; a coarse theme grows its controls.'
  },
  textScale: {
    group: 'Environment',
    note: "Draws this subtree's text that many times larger. The runtime sets it on the root from the browser's text size; 1 keeps written sizes."
  },
  textStyle: { group: 'Environment', note: 'Provides one step of the type scale as the inherited text style.' },
  contentColor: { group: 'Environment', note: 'Provides the colour that content on this surface should use.' },
  containerSize: {
    group: 'Environment',
    note: 'Declares this node a size query container and provides its content size to the subtree.'
  },
  insets: { group: 'Environment', note: 'Provides the registry a floating bar publishes into and a page reads.' },
  provide: {
    group: 'Environment',
    note: 'Provides values for keys made with createEnvironmentKey; a component reads one with ctx.environment(key).'
  }
} as const;
