---
description: "Give an AI agent the project's own components, theme tokens and a renderer, so the screens it builds use what the project already has and it can look at what it drew."
---

# Agents designing with your components

An agent asked for a screen draws it from boxes unless it knows the project already has a `PageHeader`, a `StatusPill` and an `EmptyState`, what each takes, and how the project writes them. So the dev server reads the project's components from its source, with the same checker that [describes its channels](/tooling/vite-plugin#channels-described), and offers them as MCP tools beside the [channel](/structure/agents-and-mcp) and [screen](/structure/agents-on-the-screen) tools:

| Tool               | Gives                                                                                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `library_overview` | Every component, one line each: what it is for, where it is from, how often used. A big catalog comes a page at a time with its folders; `folder` narrows it to one |
| `library_search`   | The components a few words find, best first                                                                                                                         |
| `library_get`      | One in full: each input's type, default and meaning, and the files that use it                                                                                      |
| `tokens_view`      | The theme's colours, type, radii, spacing, shadows and motion, by name                                                                                              |
| `render_frame`     | A module drawn to a PNG at a width, in the app's own pixels                                                                                                         |

## The project's components

A component is a function whose first parameter is `Inputs<P>` and that returns a child, or a class that extends `Component`. What it is for is its JSDoc, or else its props type's. An input's meaning is the JSDoc on that prop, with `@default`, `@example` and `@deprecated` read too. Inputs every control shares, such as layout props, are folded into one line, so an agent reads the inputs that make the component what it is. A component saved in a new file is in the next answer.

The `library_` tools are answered on the dev server, where the checker runs, so an agent can read them before any page is open; the instructions it gets on connecting tell it to. `gesso-components` joins the project's own components whenever the project has the package. Other libraries join when the plugin names them, and `gesso({ catalog: { libraries: [] } })` offers the project's own alone.

## The theme's tokens

`tokens_view` is answered in the page, because a theme is a value in the running app. It reads the theme in force at a control, or at the app's outermost content when none is named, and tells the agent to write `backgroundColor="surface"` rather than the colour. It gives the motion in force there too: each duration in milliseconds, each curve as CSS, and each spring with how long it settles and its move as a CSS `linear()` curve.

An app that designs something other than itself, as a design editor designs its project, names the themes it designs in with `renderThemesWith` on its render root, and the motion it times them by as `motion` beside them. `tokens_view` and `render_frame` then mean those themes when no theme is asked for, light before dark; `theme: "app"` still asks for the app's own. A design drawn in several themes (a brand's directions, a white-label app's customers) names them as `named`, each with a light side and maybe a dark one, and `drawn` names the one `light` and `dark` mean. An agent asks for one by name: `theme: "Ink"`, or `"Ink dark"`.

## Seeing what it built

`render_frame` is how an agent looks at what it wrote. It names a module from the project root, as `library_overview` gives it, and a width, and gets back a PNG: the module's default export, or its only component, or the export it names, given the inputs it passes. The page draws it with a runtime of its own on a canvas nobody sees, through the same layout, text and paint as the app, so the picture is the app's pixels.

```json
{ "module": "src/mocks/Orders", "width": 390, "height": 844, "device": { "os": "ios", "formFactor": "phone" } }
```

- **Size.** The frame is the screen to what it draws, so `UiEnvironmentKeys.viewportSize` is the frame's size. Without a height a frame is as tall as its content, which suits a component; give a whole screen a height and it fills it.
- **Device.** `device` (`{ os, formFactor }`) says what machine to draw for, and `pointer` (`fine` or `coarse`) what the person points with; a phone or tablet `device` is `coarse` unless told, so the theme is turned for touch.
- **Scale.** It draws at 1x by default. A larger `scale` (up to 3) is lowered in quarter steps, never below 1, until the picture has at most `maxPixels` device pixels: 1,000,000 by default, up to 8,000,000. The answer says the scale it drew at. A phone screen at 2x was over a megabyte as a PNG, more than some clients take in one answer.
- **Theme.** The frame's `ShellService` reports the scheme the frame is in, so a root that picks its theme from the shell, as every new project's does, is drawn in the theme asked for.
- **What went wrong.** The answer says when nothing was drawn (no height, or only the background), and what was thrown while drawing; an error the frame caused goes to the agent, not over the person's screen. A project component drawn without an input it requires is refused before it is drawn, naming the input.

A frame shares the running app's channels and services, so a screen shows real data, and a command the frame sends reaches the app as one from the screen would.

## Limits

- **The catalog needs the dev server's checker.** A packaged app has no TypeScript to read components with; on the desktop the catalog is for development or for tools that work on a project on the person's own machine ([agents in a desktop app](/structure/agents-on-the-desktop#the-project-s-components)).

## Next

[Agents in a desktop app](/structure/agents-on-the-desktop): serving all of this from Electrobun's main process.
