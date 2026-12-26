---
description: "Every property in the core registry: what it defaults to, whether it inherits, and what changing it invalidates."
---

# Properties

Look up any property an element accepts: what it resolves to when nothing sets it, whether it passes down to the nodes below, and how much work a change to it costs the next frame. There are 204 properties, grouped by what they control. [Reading the columns](#reading-the-columns) explains each column.

Every element accepts every property, because a property is a slot on a node rather than something an element declares. A property that nothing sets costs nothing: it is not stored, and it resolves to its default.

## Size

What a box asks for. Nothing here is a promise: a min or a max, a parent, or the content can all overrule it.

| Property | Default | Inherited | Invalidates | What it does |
| -------- | ------- | --------- | ----------- | ------------ |
| `width` | `unset` | no | Layout | Requested width, as a number of pixels or a length. |
| `height` | `unset` | no | Layout | Requested height, as a number of pixels or a length. |
| `minWidth` | `unset` | no | Layout | Floor on the width, applied after everything else has had its say. |
| `maxWidth` | `unset` | no | Layout | Ceiling on the width. Beats `width`, loses to `minWidth`. |
| `minHeight` | `unset` | no | Layout | Floor on the height. |
| `maxHeight` | `unset` | no | Layout | Ceiling on the height. |
| `aspectRatio` | `unset` | no | Layout | Width divided by height, as CSS `aspect-ratio`. Fills in whichever of the two is not otherwise decided, before the children are laid out: a box `width={160} aspectRatio={16 / 9}` is 90 high, and a child at `percent(100)` height or with `flex` fills those 90. `Image` and the other controls take it too. |

## Spacing

Space inside the box, space outside it, and space between children.

| Property | Default | Inherited | Invalidates | What it does |
| -------- | ------- | --------- | ----------- | ------------ |
| `padding` | `unset` | no | Layout | Space inside the border on all four sides. A number, never a tuple. |
| `paddingX` | `unset` | no | Layout | Space inside the border, left and right. The idiom, over a pair of sides. |
| `paddingY` | `unset` | no | Layout | Space inside the border, top and bottom. The idiom, over a pair of sides. |
| `paddingTop` | `unset` | no | Layout | Overrides `paddingY` on the top edge. For one edge, not for an axis. |
| `paddingRight` | `unset` | no | Layout | Overrides `paddingX` on the right edge. For one edge, not for an axis. |
| `paddingBottom` | `unset` | no | Layout | Overrides `paddingY` on the bottom edge. For one edge, not for an axis. |
| `paddingLeft` | `unset` | no | Layout | Overrides `paddingX` on the left edge. For one edge, not for an axis. |
| `paddingStart` | `unset` | no | Layout | Space inside the border on the edge the reading starts at. The idiom for one horizontal edge. |
| `paddingEnd` | `unset` | no | Layout | Space inside the border on the edge the reading ends at. The idiom for one horizontal edge. |
| `margin` | `unset` | no | Layout | Space outside the box on all four sides. Margins do not collapse. |
| `marginX` | `unset` | no | Layout | Space outside the box, left and right. The idiom, over a pair of sides. |
| `marginY` | `unset` | no | Layout | Space outside the box, top and bottom. The idiom, over a pair of sides. |
| `marginTop` | `unset` | no | Layout | Overrides `marginY` on the top edge. For one edge, not for an axis. |
| `marginRight` | `unset` | no | Layout | Overrides `marginX` on the right edge. For one edge, not for an axis. |
| `marginBottom` | `unset` | no | Layout | Overrides `marginY` on the bottom edge. For one edge, not for an axis. |
| `marginLeft` | `unset` | no | Layout | Overrides `marginX` on the left edge. For one edge, not for an axis. |
| `marginStart` | `unset` | no | Layout | Space outside the box on the edge the reading starts at. The idiom for one horizontal edge. |
| `marginEnd` | `unset` | no | Layout | Space outside the box on the edge the reading ends at. The idiom for one horizontal edge. |
| `gap` | `unset` | no | Layout | Space between children, on both axes. |
| `rowGap` | `unset` | no | Layout | Overrides `gap` between rows. |
| `columnGap` | `unset` | no | Layout | Overrides `gap` between columns. |
| `reserveBorder` | `unset` | no | Layout | The border takes room, as a CSS border does: content is laid out `borderWidth` in from each side, on top of the padding. The edges the `borders()` modifier draws take room too, each on its own side, as CSS `border-bottom` does: a header cell with its own background then stands above the rule instead of painting over it. |
| `borderEdges` | `unset` | no | Layout | The width of each edge `borders()` draws, written by the modifier, not by hand: what `reserveBorder` lays the content in from. A side without one takes `borderWidth`. |

## Flex

How a row or a column arranges its children, and how a child answers back.

| Property | Default | Inherited | Invalidates | What it does |
| -------- | ------- | --------- | ----------- | ------------ |
| `flex` | `unset` | no | Layout | The CSS shorthand: `flex={n}` is grow n, shrink 1, basis 0. |
| `flexWrap` | `unset` | no | Layout | Whether children that do not fit start a new line. |
| `alignContent` | `unset` | no | Layout | How a wrapping container distributes its lines on the cross axis, and a grid its row tracks. |
| `layout` | `unset` | no | Layout | A layout the application wrote itself, which measures and places this node's children. |
| `layoutData` | `unset` | no | Layout | A value carried to the custom layout that arranges this node. |
| `baseline` | `unset` | no | Layout | The baseline a node declares, in pixels from its top, for content the layout cannot read one from, as a painted figure or math. A row aligned on baselines lines it up with the text beside it. |
| `flexGrow` | `unset` | no | Layout | Share of the space left over that this child takes. |
| `flexShrink` | `unset` | no | Layout | Share of any shortfall this child gives up. Defaults to 1 in a flex container. |
| `flexBasis` | `unset` | no | Layout | The size grow and shrink start from, before either applies. |
| `x` | `unset` | no | Layout | Alignment of children along the x axis. Axis-relative, so it does not flip with direction. |
| `y` | `unset` | no | Layout | Alignment of children along the y axis. Axis-relative, so it does not flip with direction. |
| `selfX` | `unset` | no | Layout | One child overriding the x alignment its parent set. |
| `selfY` | `unset` | no | Layout | One child overriding the y alignment its parent set. |
| `direction` | `unset` | no | Layout | Which way a flex or scroll container runs. |

## Grid

Track definitions on the container, placement on the item.

| Property | Default | Inherited | Invalidates | What it does |
| -------- | ------- | --------- | ----------- | ------------ |
| `columns` | `unset` | no | Layout | The column tracks, as a list of sizes. |
| `rows` | `unset` | no | Layout | The row tracks, as a list of sizes. |
| `autoColumns` | `unset` | no | Layout | Size for columns the grid creates beyond the declared ones. |
| `autoRows` | `unset` | no | Layout | Size for rows the grid creates beyond the declared ones. |
| `subgrid` | `unset` | no | Layout | A nested grid taking its column tracks from the span it occupies in its parent. Column axis only. |
| `autoFlow` | `unset` | no | Layout | Which axis unplaced items fill first. |
| `justifyContent` | `unset` | no | Layout | How the column tracks are distributed when they do not fill the container. |
| `column` | `unset` | no | Layout | The column line this item starts at, counting from 1. |
| `columnSpan` | `unset` | no | Layout | How many columns the item covers. |
| `row` | `unset` | no | Layout | The row line this item starts at, counting from 1. |
| `rowSpan` | `unset` | no | Layout | How many rows the item covers. |

## Position

Taking a box out of flow, and putting it somewhere specific instead.

| Property | Default | Inherited | Invalidates | What it does |
| -------- | ------- | --------- | ----------- | ------------ |
| `position` | `unset` | no | Layout | One of `static`, `relative`, `absolute`, `sticky`. Anything but `static` makes a containing block. |
| `top` | `unset` | no | Layout | Offset from the top edge of the containing block. |
| `right` | `unset` | no | Layout | Offset from the right edge. |
| `bottom` | `unset` | no | Layout | Offset from the bottom edge. |
| `left` | `unset` | no | Layout | Offset from the left edge. |
| `zIndex` | `unset` | no | Layout | Paint and hit-test order among siblings; higher paints later and is hit first. |
| `lift` | `unset` | no | Layout | Paints this node above the tree and outside every clip its ancestors impose, keeping their transforms and scrolling. For a shared element morphing into something that clips; see `sharedElement`. |
| `liftBoundary` | `unset` | no | Layout | How far a lifted descendant rises: to the end of this node rather than the end of the frame. `Presence` marks every layer with it, so a lift is held to its own screen. |
| `anchor` | `unset` | no | Layout | The node an absolute box is placed beside. Flips and shifts to stay inside its containing block. |
| `placement` | `unset` | no | Layout | Which side of the anchor to sit on, and how to align along it. |
| `anchorPoint` | `unset` | no | Layout | A point an absolute box is placed beside, for a menu opened where the pointer is. Flips and shifts as `anchor` does, so a point near an edge opens back towards the screen rather than off it. |
| `anchorRect` | `unset` | no | Layout | A rectangle in the anchor's own coordinates to sit beside instead of the whole anchor, such as one character in a field. Flips, shifts and follows the anchor as `anchor` does. |
| `placementFallbacks` | `unset` | no | Layout | Other placements to try, in order, when the box does not fit whole on the side `placement` names. |
| `anchorOffset` | `unset` | no | Layout | Gap between the anchor and the anchored box. |
| `anchorAlignOffset` | `unset` | no | Layout | Moves the anchored box along the anchor's edge from where `placement` lines it up: in from a `-start` or `-end` edge, out past it when negative. |
| `anchorWidth` | `unset` | no | Layout | Lays the anchored box out exactly as wide as its anchor, as a dropdown under its field. |
| `inset` | `unset` | no | Layout | Shorthand for top, right, bottom and left at once. |

## Overflow and scrolling

Clipping, scroll containers, and what a wheel does when it reaches the end.

| Property | Default | Inherited | Invalidates | What it does |
| -------- | ------- | --------- | ----------- | ------------ |
| `overflow` | `unset` | no | Paint, Layout, Semantics | `visible`, `hidden`, or `scroll` and `auto`, which make the box a scroll container. |
| `scrollbars` | `unset` | no | Paint, Layout | `auto` (what `unset` means) shows a scroll container's overlay scrollbars while it scrolls; `none` never shows them, for a container scrolled by something else. |
| `scrollX` | `unset` | no | Transform | Current horizontal scroll offset. Readable and writable. |
| `scrollBehavior` | `unset` | no | None | Whether a wheel moves this container at once or animates it. Read by input, not by layout. |
| `scrollY` | `unset` | no | Transform | Current vertical scroll offset. Readable and writable. |
| `scrollWith` | `unset` | no | Layout, Transform, Semantics | Another node whose scroll offset this container takes, in the same frame. A gutter beside a field. |
| `scrollWithAxis` | `unset` | no | Transform | Which axes `scrollWith` follows: `both` (what `unset` means), `x` or `y`. |
| `overscrollBehavior` | `unset` | no | None | What happens to a wheel delta this node cannot use: chain it to an ancestor, or keep it. |
| `scrollSnapType` | `unset` | no | None | Makes a scroll container glide to the nearest snap point when a scroll ends: always (`'mandatory'`) or only when one is near (`'proximity'`). |
| `scrollSnapAlign` | `unset` | no | None | Makes the node a snap point of the snapping container above it, at its start, centre or end. |
| `overflowAnchor` | `unset` | no | None | `none` on the focused node, a node above it or its scroll container: a layout that moves it does not scroll to hold it still. |

## Paint

Fills, borders, shadows and everything else that changes pixels without changing boxes.

| Property | Default | Inherited | Invalidates | What it does |
| -------- | ------- | --------- | ----------- | ------------ |
| `backgroundColor` | `unset` | no | Paint | Fill behind the content. Takes a theme token as well as a colour. |
| `backgroundGradient` | `unset` | no | Paint | A gradient over the background colour and under the image. Built with `linearGradient` or `radialGradient`. A numeric stop offset is a pixel length along the ramp, not a fraction of it; a fraction is `percent(45)`, and a gradient whose numeric offsets all lie within 0 to 1 is refused. |
| `borderColor` | `unset` | no | Paint | Colour of the border, drawn inside the box, on all four sides. Set it with `borderWidth`: left unset, Canvas2D draws the border black and WebGPU draws none. A colour per side, or a border on one side only (CSS `border-bottom-color`), is the `borders()` modifier. |
| `borderWidth` | `unset` | no | Paint, Layout | Thickness of that border, in pixels, on all four sides. Paint alone: children are laid out over it, unless `reserveBorder` is set. A border on one side, or of another width or colour per side (CSS `border-bottom`, a table rule), is the `borders()` modifier, which also dashes or dots an edge. |
| `borderStyle` | `unset` | no | Paint | How the border is drawn: `solid`, or `dashed` as CSS `border-style`. One edge dashed or dotted (CSS `border-bottom: 1px dotted`) is the `borders()` modifier with `style`. |
| `borderRadius` | no rounding | no | Paint | Corner rounding: one number, four, or a name in the theme's shape scale (`borderRadius="medium"`), resolved at paint against the theme the element is under. Clips the background, the image and `overflow: hidden`. |
| `opacity` | `1` | no | Paint | Applies to the whole subtree, not just this node. |
| `boxShadows` | none | no | Paint | CSS `box-shadow`s: outside the box, or inside it with `inset`, following its corner radius. The first is on top. A colour may be a palette name, and the whole may be a size on the theme's shadow scale (`boxShadows="medium"`), resolved against the theme the element is under. Painted outside the node's own clip, and a node is culled only once its shadows are off screen too. |
| `visible` | `true` | no | Paint, Semantics | Hides the box and its subtree without taking it out of layout. |
| `transform` | `unset` | no | Paint, Transform | Translation, scale and rotation applied at paint time. Layout does not see it. It turns and scales about `x`, `y` plus `originX` and `originY` shares of the size: `{ originX: 0.5, originY: 0.5 }` is the middle at any size. |
| `rasterize` | `false` | no | Paint | Keeps the subtree as pixels and copies them while only what is above it moves or scales, as a camera does. Canvas2D only; drawn again when anything in it changes. In a `surfaceContent` the page shows it as a layer of its own, under the opacity and clip of the boxes above it; a rounded corner above it clips it as a rectangle. |
| `surface` | `unset` | no | Paint | Hands the box to the page as a surface with this id, which the page pans and zooms itself: a camera move never waits for the render worker. |
| `surfaceContent` | `false` | no | Paint | The child of a `surface` that the page's camera moves; it lays out in surface units. |
| `surfaceLive` | `false` | no | Paint | In a `surfaceContent`: drawn over the surface rather than into its tiles, for what answers the pointer at once, such as an outline. |
| `pageMotion` | `true` | no | Paint | False keeps this node's motion, and the motion of everything in it, on the render worker, where by default the page plays it on its own frame. |
| `pageScrollDefault` | `true` | no | None | False keeps the scroll views built under this node scrolled by the render worker, unless one sets `pageScroll` itself or a nearer node says otherwise. Unset, `pageScrollByDefault` decides (on). |
| `staged` | `false` | no | None | True builds a large subtree over several tasks, 8 ms at a time, and draws none of it until all of it is built. Lazy list items and `EmbeddedScreen` are staged. |
| `holdUnseen` | `unset` | no | Properties | Holds the subtree as it last was while it is out of view, or with `belowScale` drawn smaller than that share of its size: changes inside wait, and it catches up the frame it can be read again. For a board of many live screens. |
| `keepPicture` | `false` | no | Paint, Layout | On a `rasterize` subtree: shows its last picture and keeps its size, so its children can be unmounted and the memory they hold let go. Stretched under a zoom and not sharpened; turn it off to draw it again. |
| `pictureListener` | `unset` | no | Properties | On a `rasterize` subtree: told `current` when its kept pixels show it as it is now, `outdated` when they stop, and `gone` when nothing is kept. Wait for `current` before `keepPicture` unmounts the children. Canvas2D only. |
| `paint` | `unset` | no | Paint, Layout | A painter given a drawing surface, the resolved box and the scale it is drawn at (the device pixel ratio times any zoom above it), with the inputs it reads. Repainted when those change and not otherwise; under a zoom that is still moving, the last picture is stretched until the zoom holds. |
| `path` | `unset` | no | Paint | A static vector shape, with its own fill rule, stroke, dash, caps and joins. |
| `clipPath` | `unset` | no | Paint | Clips this node to a path, in the same vocabulary `path` takes. |
| `blur` | `unset` | no | Paint | Blurs a painted node's own picture, in pixels. Not a backdrop blur. |
| `grayscale` | `unset` | no | Paint | Takes the colour out of the node and its subtree: 1 is wholly grey, 0 leaves it as it is. |
| `backdropBlur` | `unset` | no | Paint | Blurs what is drawn behind the node, inside its box, in pixels: `backdrop-filter: blur()`. Both renderers draw it. |

## Text

The text style properties are the inherited ones. Set them on a container and everything below reads them.

| Property | Default | Inherited | Invalidates | What it does |
| -------- | ------- | --------- | ----------- | ------------ |
| `color` | black | yes | Paint | Text colour. Inherited by text that sets none, unless a nearer `textStyle` provides its own, and a theme token resolves against the theme where the text is painted. |
| `fontFamily` | `system-ui, sans-serif` | yes | Paint, Layout | Font stack, as a CSS family list. |
| `fontSize` | `14` | yes | Paint, Layout | Size in pixels. |
| `fontWeight` | `normal` | yes | Paint, Layout | A number, a numeric string, or a CSS keyword. |
| `lineHeight` | `20` | yes | Paint, Layout | Line box height in pixels, or 'normal': the font's own ascent, descent and declared line gap, as CSS line-height: normal. The default is the body line, 20 on 14; a node that sets its own fontSize alone gets 1.2 times it, and so does the text below it, unless the line it inherits is 'normal'. |
| `letterSpacing` | `0` | yes | Paint, Layout | Extra space between characters, in pixels. |
| `textAlign` | `start` | yes | Paint | How lines sit within the text box. |
| `textDirection` | `ltr` | yes | Paint | Base direction for bidirectional text. |
| `fontStyle` | `normal` | yes | Paint, Layout | Upright or sloped: `normal`, `italic` or `oblique`. |
| `fontStretch` | `normal` | yes | Paint, Layout | The width axis, as CSS keywords. Reaches a variable font's `wdth`. |
| `fontVariant` | `normal` | yes | Paint, Layout | The one variant a canvas font string carries: `normal` or `small-caps`. |
| `fontVariantNumeric` | `normal` | yes | Paint, Layout | `tabular-nums` turns on the font's `tnum`, so digits share one width. Declared families only. |
| `fontKerning` | `auto` | yes | Paint, Layout | Whether the shaper applies the font's kerning pairs. |
| `textDecoration` | `none` | yes | Paint | Lines drawn with the text: `underline`, `line-through`, or both. Paint only. |
| `textDecorationStyle` | `solid` | yes | Paint | How the decoration lines are drawn: `solid`, `wavy`, `dotted` or `dashed`. Paint only. |
| `textShadows` | none | yes | Paint | CSS `text-shadow`s: the glyphs and their decorations moved by the offset, blurred and filled in the shadow's colour, under the text, the first on top. A shadow's alpha is its colour's alone. Inherited, as in CSS. Paint only. |
| `textDecorationColor` | `unset` | yes | Paint | The decoration lines' colour, a theme token or a colour; unset, the text's. Paint only. |
| `lang` | `unset` | yes | Paint, Layout, Semantics | The text's language, a BCP 47 tag; unset is the page's. Picks per-language glyph forms where the canvas can, and reaches the editing field and the semantics mirror. |
| `spans` | `unset` | no | Content, Layout, Semantics | The paragraph as runs of `{ text, style }` instead of one string. Set instead of `text`: the runs concatenated are the text, so offsets mean the same thing either way. |
| `verticalAlign` | `unset` | no | Paint | How a text run sits against the baseline of its line. |
| `textWrap` | `unset` | no | Paint, Layout | How text breaks into lines. `word` (what `unset` means) breaks where Chrome does by default; `none` never breaks (`white-space: nowrap`); `char` breaks between any two characters (`word-break: break-all`); `break-word` and `anywhere` break a word only when it is too wide for its line alone (`overflow-wrap: break-word` or `anywhere`; `word-wrap: break-word` is `break-word`, `word-break: break-word` is `anywhere`). |
| `maxLines` | `unset` | no | Paint, Layout | Lines kept before the rest is dropped. Pairs with `textOverflow`. |
| `fitText` | `unset` | no | Paint, Layout | Shrinks the font size a step at a time until the box is within `maxWidth` and `maxHeight`. Texts with one `group` take the smallest size any of them shrank to. |
| `fitTextScope` | `false` | no | Layout | The texts below share their `fitText` groups only with each other: one card, one frame. |
| `wordSpacing` | `unset` | no | Paint, Layout | Extra space after each space, as CSS `word-spacing`. Set on the text itself. |
| `tabSize` | 8 | no | Paint, Layout | How far apart the tab stops are, in spaces of the text's font, as CSS `tab-size`. Set on the text itself. |
| `hyphens` | 'manual' | no | Paint, Layout | Whether a word that does not fit its line is broken with a hyphen, as CSS `hyphens`: `manual` at the soft hyphens (U+00AD) in the text, `auto` also by the rules of its language (`useHyphenation`), `none` at neither. Set on the text itself. |
| `textOverflow` | `unset` | no | Paint, Layout | What happens to a line that does not fit its box: `clip` cuts it at the edge, `ellipsis` ends it in "…". Left out, it runs on past the box. |
| `text` | `unset` | no | Content, Layout, Semantics | The string a text node draws. Changing it remeasures and relayouts. |

## Editing

The properties an editable node adds. Set by `TextInput` and `TextArea`; usable directly.

| Property | Default | Inherited | Invalidates | What it does |
| -------- | ------- | --------- | ----------- | ------------ |
| `value` | `unset` | no | Content, Layout, Semantics | The text of an editable node. Write the reported value back to get a controlled field. |
| `placeholder` | `unset` | no | Paint, Layout | Shown while the value is empty. |
| `multiline` | `unset` | no | Paint, Layout, Properties | Whether Enter inserts a newline and the text wraps. Off, the text and placeholder stay on one line, as an input does. |
| `readOnly` | `unset` | no | Properties | Selectable and focusable, but not editable. |
| `secret` | `unset` | no | Paint, Layout, Semantics | A password field: drawn as bullets, copies nothing, and is edited through a password input. Single-line. |
| `inputMode` | `unset` | no | Properties | Which keyboard a phone shows, as HTML `inputmode` names them: `numeric`, `decimal`, `email`, `tel`, `url`, `search`, `text` (the full keyboard, as when unset) or `none`. |
| `spellCheck` | `unset` | no | Properties | Whether the browser checks spelling and marks the misspelled words of the field being edited. Off by default. |
| `caretColor` | `unset` | no | Paint | Colour of the caret. Falls back to the text colour. |
| `selectionColor` | `unset` | no | Paint | Fill behind selected text. |
| `matchColor` | `unset` | no | Paint | Fill behind a find match. |
| `placeholderColor` | `unset` | no | Paint | Colour of the placeholder text. |
| `editor` | `unset` | no | Properties | The editable text model backing this node, when the app supplies its own. |

## Interaction

Whether a node can be hit, focused, selected, or used at all.

| Property | Default | Inherited | Invalidates | What it does |
| -------- | ------- | --------- | ----------- | ------------ |
| `cursor` | `unset` | no | None | CSS cursor shown over this node. Resolved on hover and applied to the canvas by the shell. |
| `selectable` | `unset` | no | Properties | Whether the pointer may select text in this subtree. Read up the ancestor chain, like `user-select`. |
| `editingGroup` | `unset` | no | Properties | Makes the editables inside select as one, with edits over a selection across them going to `onEdit`. See text editing. |
| `textInput` | `unset` | no | Properties | Makes the node a surface that keeps its own text: typed text, IME composition and the clipboard reach it as events through the editing proxy. See text editing. |
| `pointerEvents` | `unset` | no | Properties | Whether the node takes pointer input, or lets it through to what is behind. |
| `touchEmulation` | `unset` | no | Properties | Takes a mouse over the subtree as a finger: no hover without a press, hover dropped when it lifts, as a browser device mode does. |
| `focusable` | `unset` | no | Properties | Whether focus can land here at all, by tab, by click or by `focus()`. |
| `tabStop` | `unset` | no | Properties | Whether Tab stops here. `false` keeps a focusable container out of the cycle, as `tabindex="-1"` does. |
| `disabled` | `unset` | no | Properties, Semantics | Blocks input and publishes the disabled state to the mirror. |
| `inert` | `unset` | no | Properties, Semantics | Puts the node and its subtree out of reach, as HTML `inert`: no presses, no focus, nothing for a screen reader. Drawn as before. |
| `surfaceHover` | `unset` | no | Paint | In a `surfaceContent`: the page outlines the box under the pointer itself, on the frame the pointer moves. |
| `surfaceHoverOverlay` | `false` | no | Paint | On a `surfaceLive` subtree that follows the hover: left out while the page's own outline is newer. |
| `hitTestable` | `unset` | no | Properties | Whether hit testing considers this node at all. |
| `hitSlop` | `unset` | no | Transform | Grows the area that takes a press past the box, by one number or per side, without changing the layout. |
| `visualState` | normal | no | Paint | The pointer states `interactive` publishes, hovered and pressed. No renderer paints from it: give `interactive` its `hovered` and `pressed` values to change how a state looks. |

## Semantics

What the node publishes to the accessibility mirror, since a canvas has no DOM to read.

| Property | Default | Inherited | Invalidates | What it does |
| -------- | ------- | --------- | ----------- | ------------ |
| `role` | `unset` | no | Semantics | What the node is, as far as assistive technology is concerned. Validated on write. |
| `label` | `unset` | no | Semantics | The accessible name. |
| `description` | `unset` | no | Semantics | Longer detail, read after the name. |
| `live` | `unset` | no | Semantics | A live region: polite or assertive. Its text is announced when it changes. |
| `states` | `unset` | no | Semantics | Checked, expanded, busy, and the rest. Validated on write. |
| `valueNow` | `unset` | no | Semantics | Current value of a range widget. |
| `valueMin` | `unset` | no | Semantics | Lowest value that range accepts. |
| `valueMax` | `unset` | no | Semantics | Highest value that range accepts. |
| `valueText` | `unset` | no | Semantics | A human reading of the value, where the number alone would not do. |
| `posInSet` | `unset` | no | Semantics | Which item in a set this is, counting from 1. |
| `setSize` | `unset` | no | Semantics | How many items the set holds, including any not built yet. |
| `activeDescendant` | `unset` | no | Semantics | The node that's active while this one keeps focus, such as a combobox's highlighted option. Read as if it had focus. |
| `controls` | `unset` | no | Semantics | The node this one shows or changes, such as the list a combobox's field has open. |
| `autocomplete` | `unset` | no | Semantics | What a field offers as it is typed into: `list`, `inline` or `both`. |
| `agentConfirm` | `unset` | no | None | An AI agent's press, typing or key on this control, or anything inside it, is put to the person first: a string is the question, `true` asks one written from the control's name, `false` lets a control inside a marked one through. See [the screen tools act as the person](/structure/agents-and-mcp#the-screen-tools-act-as-the-person). |
| `orientation` | `unset` | no | Semantics | Which way a tablist, toolbar, list or separator runs, when not the way its role assumes: a column of tabs is `vertical`. |
| `level` | `unset` | no | Semantics | How deep a tree item sits, 1 for a root. A tree is a flat list of rows, so nothing else carries this. |
| `rowIndex` | `unset` | no | Semantics | A row's place among all its grid's rows, counting from 1 and counting the ones not mounted. Set on the row. |
| `columnIndex` | `unset` | no | Semantics | A cell's place among all its grid's columns, counting from 1 and counting the ones not mounted. |
| `rowCount` | `unset` | no | Semantics | How many rows a grid or table holds in all, or -1 when not known. |
| `columnCount` | `unset` | no | Semantics | How many columns a grid or table holds in all, or -1 when not known. |

## Media

Bitmaps and video frames, both resolved on the shell thread and drawn inside the box.

| Property | Default | Inherited | Invalidates | What it does |
| -------- | ------- | --------- | ----------- | ------------ |
| `image` | `unset` | no | Paint | A decoded bitmap drawn inside the box, clipped by `borderRadius`. |
| `video` | `unset` | no | Paint | A video surface drawn where an image would be, under the same fit and clip. |
| `src` | `unset` | no | None | The URL an `Image` loaded its picture from, for tools that read the tree; nothing draws it. |
| `srcFailed` | `unset` | no | None | Each URL an `Image` tried and what it failed with, when none loaded. For tools; nothing draws it. |
| `objectFit` | `unset` | no | Paint | How that bitmap or surface fills the box: `fill`, `cover`, `contain`, `none`. |
| `objectPosition` | `unset` | no | Paint | Where the picture sits in the room `objectFit` leaves or cuts off, as CSS `object-position`: `{ x, y }`, each 0 at the start, 0.5 in the middle, 1 at the end. |

## Virtualization

What a virtualized container writes on its rows so the runtime can reason about the ones it cannot see.

| Property | Default | Inherited | Invalidates | What it does |
| -------- | ------- | --------- | ----------- | ------------ |
| `virtualIndex` | `unset` | no | Properties | Which item in the full list this mounted row is. |
| `virtualLead` | `unset` | no | Properties | Space standing in for the rows above the window. |
| `virtualWindow` | `unset` | no | Properties | The range currently built, and the estimate for everything outside it. |
| `virtualSheet` | `unset` | no | Properties | Marks the surface a `LazySheet` windows on both axes, and carries the geometry it was given. |

## Environment

Values provided at one node and inherited by everything under it.

| Property | Default | Inherited | Invalidates | What it does |
| -------- | ------- | --------- | ----------- | ------------ |
| `theme` | `unset` | no | Environment | Provides a palette and a type scale to this subtree. |
| `pointer` | `unset` | no | Environment | Says this subtree is used with a finger (coarse) or a mouse (fine), over the device; a coarse theme grows its controls. |
| `textScale` | `unset` | no | Environment | Draws this subtree's text that many times larger. The runtime sets it on the root from the browser's text size; 1 keeps written sizes. |
| `textStyle` | `unset` | no | Environment | Provides one step of the type scale as the inherited text style. |
| `contentColor` | `unset` | no | Environment | Provides the colour that content on this surface should use. |
| `provide` | `unset` | no | Environment | Provides values for keys made with createEnvironmentKey; a component reads one with ctx.environment(key). |
| `containerSize` | `unset` | no | Environment | Declares this node a size query container and provides its content size to the subtree. |
| `insets` | `unset` | no | Environment | Provides the registry a floating bar publishes into and a page reads. |

## Reading the columns

**Default** is what the property resolves to when no ancestor provides it and nothing sets it. `unset` means the property holds no value, and whatever reads it decides what to do: for a length, that usually means sizing from content. A default in plain words rather than in code is an object, described because printing it would not help.

**Inherited** means a node reads the value through its environment, so a value set on a container reaches every node below it. 18 properties inherit, and all of them are text properties: font, colour, alignment, decoration, direction and language. Set `color` on a container and every text node below it reads that colour. The properties in [Environment](#environment) work the other way: they provide a value to a subtree.

**Invalidates** is what a change to the value marks dirty, which decides how much work the next frame does:

| Value | What the next frame does |
| ----- | ------------------------ |
| `Paint` | Paints the node again. |
| `Layout` | Lays out the box again, and whatever depends on it. |
| `Content` | Measures the text again. |
| `Transform` | Moves what is already painted. |
| `Semantics` | Publishes the accessibility record again. |
| `Environment` | Builds again the environment the node provides to its subtree, so the nodes below read the new value. |
| `Properties` | Marks the value as changed and schedules none of the above, for a value that input or paint reads when it needs it. |
| `None` | Nothing. Whatever reads the value reads it when it needs it. |

The groups are editorial. In a group, the properties are in the order the registry declares them.

## How this page is made

Do not edit this page. `pnpm docs:reference` generates it from the registry in `packages/core/src/properties/UiProperty.ts`, so the defaults, inheritance and invalidation are the values the runtime uses. The notes and the groups are written by hand in `apps/docs/src/reference/property-notes.ts`.

## Next

The [API index](/reference/api) is the other generated page: the names an application imports, rather than the properties it sets.
