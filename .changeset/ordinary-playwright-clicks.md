---
'gesso-testing': patch
'gesso-core': patch
'gesso-framework': patch
---

Test a real Gesso app in a browser with ordinary Playwright code.
Playwright could always find a control by its role and name, but a click
on it failed: the canvas is on top of the element Playwright found, so it
waited for that to change until the test timed out.

`withGesso(page)`, from the new entry `gesso-testing/playwright`, changes
that for one page. `getByRole('button', { name: 'Save' }).click()` then
scrolls the control into view, waits for it to be enabled and still,
checks that nothing the app draws covers it, and presses the canvas with
a real pointer. `fill`, `check`, `press`, `hover`, `dragTo` and `tap` work
too, and an element of the page's own behaves as it did. Put it in a
fixture once and the tests need nothing else. The new page
[Testing in a browser](https://gesso-docs.vercel.app/guide/browser-tests)
shows how.

For it, the accessibility mirror takes one more action, `reveal`: the
node scrolls into view, and `UiSemanticsUpdate.reached` says what a press
at its centre would reach. The hidden field an editable is typed through
carries `data-gesso-editing`.
