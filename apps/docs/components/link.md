---
description: 'Link: a control that goes somewhere, to a screen of your app or to a URL the shell opens, with its underline modes, keyboard and semantics.'
---

# Link

`Link` is a control whose press takes the reader somewhere else: another screen of your app, or a page outside it. It declares the `link` role, so a screen reader lists it with the other links and says that it goes somewhere. A link navigates; a [Button](/components/button) acts.

<LiveExample id="link" height="300" />

<<< @/src/examples/LinkExample.tsx#link

The three section links stay inside the app. "Track parcel" asks the shell to open the carrier's page. "Download invoice" is disabled, and "Help centre" draws its own content while its `label` stays the name.

## Where a link goes

A canvas has no `<a>` element and no navigation that the browser does for you. So following a link is a request: `to` goes to a route of your app, `href` asks the shell to open a URL, and `onPress` runs your own code first.

| What you pass   | What happens                                                                                |
| --------------- | ------------------------------------------------------------------------------------------- |
| `to`            | `RouterService` navigates to one of your app's own URLs                                     |
| `href`          | `ShellService.openUrl` asks the host to open it, outside the app                            |
| `onPress`       | Runs first, before `to` or `href`: the place to record a click                              |
| `onPress` alone | An in-app link that changes the screen itself; it cannot open somewhere new, so prefer `to` |
| `to` and `href` | `to` wins                                                                                   |

```tsx
<Link label="Release notes" href="https://juniper.example.com/journal" />
<Link label="Settings" to="/settings" />
<Link label="Order #4821" to={to(OrderRoute, { order: '4821' })} />
```

`to` takes a URL or a `RouteTarget` from `to(route, params)`, so a missing parameter is a compile error. The shell request works the same in a page, a worker, a desktop window and a test, because the component never touches `window`. [State and services](/guide/state-and-services) covers `ShellService`.

## Opening somewhere new

People expect a link to open in a new tab on Command-click, Control-click or a middle click. A `Link` with `to` does that:

| How it is activated                                     | `to`                                                       | `href`                    |
| ------------------------------------------------------- | ---------------------------------------------------------- | ------------------------- |
| Click, Enter or Space                                   | `onPress`, then the router navigates in place              | `onPress`, then `openUrl` |
| Cmd-click, Ctrl-click, middle click, Cmd- or Ctrl-Enter | `onPress`, then `ShellService.openRoute`; the screen stays | The same as a plain click |

The shell decides what "somewhere new" is: a new tab in a browser, a new window in a desktop app, or a navigation in place when there is no address to open. [Routing](/structure/routing#links-and-opening-a-screen-somewhere-new) has the details. A link accepts Command or Control on every platform, because the render worker cannot tell which platform it is on.

## The underline

| `underline` | Use it for                                                         |
| ----------- | ------------------------------------------------------------------ |
| `'hover'`   | The default: colour at rest, a rule under the pointer              |
| `'always'`  | A link inside a sentence, where colour alone does not set it apart |
| `'none'`    | A link that is clearly one already: a navigation row or a footer   |

The rule is a real `textDecoration` on the words the component draws. When you pass `children`, you draw the content and decorate it yourself.

## Props

| Prop        | Type                    | Default   | What it does                                                                       |
| ----------- | ----------------------- | --------- | ---------------------------------------------------------------------------------- |
| `label`     | `string`                | `''`      | The words on it, and its accessible name                                           |
| `href`      | `string`                | none      | Opened through `ShellService` when the link is activated                           |
| `to`        | `string \| RouteTarget` | none      | An in-app destination: navigated to in place, or opened somewhere new on Cmd-click |
| `onPress`   | `() => void`            | none      | Called on activation, before `to` is followed or `href` opened                     |
| `underline` | `LinkUnderline`         | `'hover'` | The rule under the words: `always`, `hover` or `none`                              |
| `disabled`  | `boolean`               | `false`   | Refuses activation, and paints the words in the disabled ink                       |
| `children`  | `UiChild`               | none      | Content instead of the label's text; `label` stays the accessible name             |
| `ref`       | `UiNodeRef`             | none      | Receives the node that is the link, for focusing it or anchoring something to it   |

Every prop takes a plain value or an Observable of one and follows it as it changes. The ink is the `controlAccent` palette name, and the disabled ink is `controlForegroundDisabled`. To recolour a link, put a theme around it, as [Restyling the controls](/components/restyling) shows.

## Behaviour

| Key                         | What it does                                                          |
| --------------------------- | --------------------------------------------------------------------- |
| `Enter`                     | Follows the link                                                      |
| `Cmd-Enter` or `Ctrl-Enter` | Opens a `to` destination somewhere new; an `href` opens as on `Enter` |
| `Space`                     | Follows the link, through the runtime's default for a focused link    |

- **Focus:** Tab reaches a link and skips a disabled one. A link draws the control focus ring.
- **Screen reader:** the role is `link` and the name is `label`, also when `children` draws something else. A disabled link stays in the semantics tree and is announced as disabled.
- **Small width:** a link is as wide as its words. Inside a sentence, put the text and the link in a row with `flexWrap="wrap"`, as the example does, so the link moves to the next line at a narrow width.

## When to use something else

- For an action on this screen, such as Save, Delete or Show more, use a [Button](/components/button). Its `plain` variant looks like a link and announces itself as a button.
- For a row of words that chooses which panel shows, use [Tabs](/components/tabs).
- For a trail of parent pages, use a [Breadcrumb](/components/breadcrumb).

## Next

[Chip](/components/chip) is the next control in Actions: a pill that is on or off, for a row of filters.
