---
description: Make an application follow light and dark, let a host or the application choose the appearance, and add density and contrast.
---

# Light and dark

A Gesso application draws into a canvas, so it inherits nothing from the
page around it: no stylesheet reaches it, and `prefers-color-scheme`
changes no colour it paints. The shell reports the appearance, and the
application maps it onto a theme.

<LiveExample id="appearance" height="320" />

Use the appearance toggle in this site's navigation bar. The order card
changes with it, because the canvas follows the page's toggle, not your
operating system's setting. That difference is what the API is for.

## Reading it in a component

`ShellService.colorScheme` is a cell holding `'light'` or `'dark'`,
which the shell keeps current. A theme is a `computed` over it:

<<< @/src/examples/AppearanceExample.tsx#theme

`theme` is an environment value: provided at one node and inherited by
everything below it. Because it is an ordinary prop that accepts a cell,
mapping the scheme onto a theme is the binding. A change of appearance
writes new colours onto the nodes that are already there. No component
function runs again and nothing is rebuilt, so a large screen changes
appearance in one frame.

`textStyle` goes with it, and gives the text below the theme's own font
and size. It brings a colour too. Text that names no colour takes the
colour of the nearest `textStyle`, or the theme's `text` where there is
none. So take the style from the same theme, as here: a style that stays
the same while the theme changes leaves dark text on a dark background.

`lightTheme` and `darkTheme` ship with `gesso-core` as a starting point.
The framework reports which appearance the platform is in and has no
opinion beyond that, so an application with its own palette maps the
same signal onto that. This site does: `brandLightTheme` and
`brandDarkTheme` answer the same token names in the site's own colours,
and `src/examples/brandTheme.ts` is the whole of them.

## Telling the shell what to report

By default the shell follows `prefers-color-scheme`. A host with a
control of its own overrides it:

```ts
const app = createApp({
  colorScheme: 'dark' // 'auto' (the default), 'light', or 'dark'
});

// Later, when the person changes their mind:
app.setColorScheme('light');
```

This page does exactly that. It passes the site's current appearance
when the example is created, and calls `setColorScheme` when the toggle
moves. Passing it at creation keeps the first frame from showing the
appearance the reader did not choose. `GessoApp` and `createSyncApp`
take the same option and method.

When the control is the application's own, drawn on the canvas, the
application tells the shell instead, from whichever thread it runs on:

```ts
ctx.inject(ShellService).preferColorScheme('dark'); // or 'light', or 'auto'
```

The shell does what `setColorScheme` would, and `colorScheme` reports
the answer. That is how a stored setting reaches the first frame: the
host reads it before mounting and passes it as `colorScheme`, and the
application calls `preferColorScheme` when the person changes it.

## Density and contrast

`UiTheme` carries two more settings, and they combine with light and
dark instead of forking it:

```ts
const theme = computed(() => {
  const base = shell.colorScheme.value === 'dark' ? appDarkTheme : appLightTheme;
  return withContrast(withDensity(base, settings.density.value), shell.contrast.value);
});
```

- `withDensity` scales the spacing and nothing else, so a compact
  setting tightens every box and leaves the type alone.
- `withContrast` raises every foreground until it clears a 7:1 ratio
  against the surface it is drawn on, when given `'high'`.

`shell.contrast` is `'high'` while the person has turned up contrast in
the operating system (`prefers-contrast: more`, or Windows' forced
colours) and `'standard'` otherwise. Density has no platform setting.
[Themes and the environment](/appearance/themes-and-the-environment)
covers both in full.

## A setting of your own

An application that offers its own light, dark and auto control keeps
that choice as application state, on a channel or in a store, and
combines it with what the shell reports:

```ts
const scheme = computed(() =>
  settings.appearance.value === 'auto' ? shell.colorScheme.value : settings.appearance.value
);
```

The framework does not store the choice for you, because where a
preference lives (a file, a database, or storage behind a shell request)
is the application's decision. [An appearance
setting](/recipes/appearance-setting) builds the whole screen.

## Next

[Translating](/guide/translating) puts the application's words, numbers
and dates in the person's language, and switches it while the app runs.
