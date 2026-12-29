---
'gesso-components': minor
---

`controlTokens` has a `menu` group: the ground a `Menu` is drawn on, a palette name, and the shadow under it. They are `surface` and none, as before. An application whose page is `surface` too gives its menus a ground of their own:

```ts
const theme = withThemeExtension(lightTheme, controlTokens, {
  ...controlTokens.defaults,
  menu: { background: 'background', shadow: 'medium' }
});
```

A tooltip no longer opens when Escape, Enter or Space closes a menu, a popover or a dialog and gives focus back to the button that opened it. It stood over the page, and took the next Escape for itself. Tab, an arrow, or code that moves focus on its own still opens it.

`tooltip()` has `sharesEscape`: the Escape that closes the tooltip goes on to the page as well. For an application where Escape always means something more, as in an editor. Off by default, as before.

A `Menu` writes its shortcuts in `textMuted`. They were in the ink of a control that is off, too faint to read; a row that is off still is.
