---
'gesso-components': minor
---

A letter typed in a `Menu` without a search field goes to the next item it starts, as in a system's menu. The menu keeps the plain keys it has no use for as well: `Delete` pressed in a menu ran the page's shortcut for it, behind the menu. A key held with Command, Control or Option still goes on to the page.

`controlTokens.menu` has an optional `row`: the height, the text style and weight, the start of the labels and the highlight of a menu's rows, for an application whose own menus have a look of their own. Without it, rows are drawn as before.

A `Menu` and a `Popover` mark their entry in `OverlayService` as `leaving` while they fade out, as a `Dialog` does, so an application that asks what is open is not told of one on its way out.
