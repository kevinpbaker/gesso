---
description: Drive a built Gesso app with ordinary Playwright code, by adding one fixture that puts each click on the canvas.
---

# Testing in a browser

`withGesso` from `gesso-testing/playwright` lets Playwright press what a
canvas draws. Add it to a fixture once. After that,
`page.getByRole('button', { name: 'Save' }).click()` works as it does on
any page.

[Component tests](/guide/testing) are quicker and explain more, so keep
most of your tests there. Use a browser for what only a browser has: the
built app, its workers, and a whole flow across several screens.

This waitlist is what the test below works through:

<LiveExample id="browsertests" height="260" />

<<< @/src/examples/BrowserTestsExample.pw.ts#joins

## Setting up

Install Playwright's test runner and a browser for it:

```bash
npm install --save-dev gesso-testing @playwright/test
npx playwright install chromium
```

Tell Playwright how to start your app:

```ts
// playwright.config.ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  use: { baseURL: 'http://localhost:5173' },
  webServer: { command: 'npm run dev', url: 'http://localhost:5173' }
});
```

Then write the fixture, and import `test` from it instead of from
Playwright:

<<< @/src/examples/BrowserTestsFixture.ts#fixture

`npx playwright test` runs the tests in `e2e`. If vitest runs in the same
project, add `e2e/**` to its `exclude` list, because it collects
`.spec.ts` files too.

`withGesso` returns the page it was given. For a page your test opens
itself, such as a popup, call `await withGesso(popup)` before you use it.

## Why a click needs help

Playwright finds your controls without any help. The shell keeps an
element for each one in [the mirror](/access/the-mirror), with the role
and the name a screen reader reads, so a control your test cannot find is
one a screen reader cannot find either.

The mirror never takes the pointer, though. Playwright sees that a click
on the element would land on the canvas in front of it, and waits for
that to change until the test times out.

With `withGesso`, a click on a mirrored element goes like this:

1. The app scrolls the control into view and says where it is.
2. Playwright waits until it is visible, enabled and holding still.
3. The app is asked what a press at that point would reach. If that is
   another control, the click waits for it to go away.
4. The browser presses the canvas there, with a real pointer.

So a click fails for the reasons a person's would. Press a button that is
behind a dialog, and after five seconds, or the action's own `timeout`,
the test says what is in the way:

```text
locator.click: a press on getByRole('button', { name: 'Print labels' }) would
reach dialog "Refund order #4999?", which the app draws over it.
```

`force: true` skips these steps, as it does on any page.

## What works

These actions reach a mirrored element. On an element of the page's own,
such as a [DOM island](/guide/dom-islands), they are Playwright's,
unchanged.

| Action                              | On a Gesso control                                                     |
| ----------------------------------- | ---------------------------------------------------------------------- |
| `click`, `dblclick`, `hover`, `tap` | As above. Every option works, `button`, `modifiers` and `position` too |
| `dragTo`                            | Presses one control and lets go over another                           |
| `check`, `uncheck`, `setChecked`    | Presses a checkbox, switch or radio button, and waits for it to answer |
| `fill`, `clear`                     | Focuses a field and replaces what it holds, as typing does             |
| `press`, `pressSequentially`        | Focuses the control, then sends the keys                               |
| `focus`, `blur`                     | Moves the app's focus                                                  |
| `inputValue`                        | Reads a field                                                          |

A [Select](/components/select) is a button with a list, so press it and
then press the option:

```ts
await page.getByRole('combobox', { name: 'Kind of shop' }).click();
await page.getByRole('option', { name: 'Florist' }).click();
```

## Asserting

Playwright's assertions read the mirror as they are: `toBeVisible`,
`toBeChecked`, `toBeDisabled`, `toHaveAccessibleName` and the rest, each
waiting for the app to catch up. Text fields are the exception. The
element Playwright finds is not an `<input>`, so assert its text, and
assert focus by the field's name:

<<< @/src/examples/BrowserTestsExample.pw.ts#asserts

`toHaveValue` and `toBeFocused` do not work on a text field. Focus on
anything else is `toBeFocused`, as usual.

## Limits

- **The mirror has to be on.** It is unless the app sets
  `accessibility: false`, and with it off there is nothing to find.
- **Only locators change.** `page.click(selector)` and element handles
  still see the canvas in the way.
- **`ControlOrMeta` is the test machine's key.** The app goes by the
  browser's user agent, and Playwright's device profiles set that:
  `devices['Desktop Chrome']` says Windows on a Mac too. There, send the
  app `Control+Z`. `fill` and `clear` pick the right key themselves.
- **A link inside a paragraph has no box of its own.** Send it the click a
  screen reader would: `link.dispatchEvent('click')`. If the link opens a
  new tab, the browser may block it, because nobody pressed anything.
- **Rows that are not mounted are not there.** A
  [virtualised list](/layout/virtualization) mounts what is near the
  viewport, so scroll it with `page.mouse.wheel` until the row appears.
- **A screenshot is still a screenshot.** Nothing here compares pixels.
  Playwright's `toHaveScreenshot` does, and canvas text looks different
  on each system.

This repository runs its own checks of `withGesso`, and the test above,
in Playwright's Chromium, Firefox and WebKit.

## Next

[Flex in full](/layout/flex) starts the Layout group: every flex prop,
and how a row or column shares its space.
