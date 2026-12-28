---
description: Build an app with its own light, dark and match-the-system setting, resolved against what the shell reports and provided as the root's theme.
---

# An app with an appearance setting

Most apps offer three appearance choices: light, dark, and match the system. Gesso reports which appearance the platform is in, and the app decides what to do with it. This recipe builds Juniper Ceramics' preferences screen with that setting, and keeps `system` a deferral to the platform, not a colour.

It builds on [light and dark](/guide/appearance), which explains how a theme reaches every component.

<LiveExample id="recipeappearance" height="320" />

Choose Light or Dark, and the screen stops following the appearance toggle in this site's navigation bar. Choose `Match the system`, and it follows the toggle again, which plays the platform's part here.

## The choice is not the answer

<<< @/src/examples/RecipeAppearanceExample.tsx#choice

There are three values, and one of them means "ask the platform". Do not resolve `system` to light or dark at the moment someone chooses it. The platform can change while the app is open, on a schedule or when someone flips the setting in the operating system, and a choice that was resolved once cannot follow that change.

## One rule, two inputs, one theme

<<< @/src/examples/RecipeAppearanceExample.tsx#app

Two cells decide the appearance:

- `appearance` is the person's choice, held by the app.
- `ShellService.colorScheme` is what the platform is in. The shell writes it, and the app only reads it.

`scheme` holds the one rule between them: an explicit choice wins, and `system` passes the question to the platform. `theme` maps the answer onto `lightTheme` or `darkTheme`.

A `computed` emits only when its result changes. That matters here, because `theme` is an environment value that every node below the root inherits. When the platform changes under an explicit choice, `scheme` gives the same answer, and nothing below the root is touched.

### Provide it at the app's root

The `column` that provides `theme` is the app's root, so every control below it follows the setting without knowing it exists. The radio group and the conversation card name only theme tokens, such as `color="textMuted"`. It provides `textStyle` beside `theme`, for the reason [light and dark](/guide/appearance#reading-it-in-a-component) gives: text that names no colour takes the colour of the nearest `textStyle`, so the style has to change with the theme.

A theme provided again overrides the one above it, for its subtree only. This example sits inside this site's own themed root and overrides it. The same mechanism gives a light app a dark panel. [Themes and the environment](/appearance/themes-and-the-environment) covers how a theme is provided and what a change costs.

### Say what "match" means now

While the choice is `system`, a line under the radio group says what the system is set to. Without it, a person who chose `Match the system` and sees a light screen cannot tell whether the setting works. The line reads `shell.colorScheme` too, so it changes with the platform.

## Keep the choice

The example holds the choice in an `internalState`, which lasts as long as the screen. A real app keeps it with its other preferences: in a service, or behind a channel when it crosses threads, as [state and services](/guide/state-and-services) shows.

A stored choice also has to reach the first frame, or someone who chose light on a dark system sees a dark frame first. For that, the app tells the shell its choice with `ShellService.preferColorScheme`, and the host passes the stored choice when it creates the app. `colorScheme` then reports the answer itself, and the app needs no rule of its own. [Telling the shell what to report](/guide/appearance#telling-the-shell-what-to-report) shows both halves.

## Next

[Loading, failing, and saving](/recipes/loading-and-saving) builds a screen that loads a record, shows a retry when the load fails, and saves a change.
