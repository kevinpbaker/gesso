---
description: 'A one-minute decision: the applications Gesso is for, the pages it is not for, and what to use instead of it in each case.'
---

# Is Gesso for your project?

Three questions. If the answers are yes, no, no, Gesso is the right
tool; otherwise something else is, and this page names it.

## Does the interface have work to do while it draws?

Gesso exists for the interface that is busy: an editor diffing a large
document, a console over a live feed, a dashboard that ingests while you
scroll, a simulation stepping under its controls, a tool with a hundred
thousand rows and a filter that narrows them as you type. On the web all
of that shares one thread with layout and paint, and the person watches
them take turns. Gesso puts the interface on a render worker and the
application on a worker of its own, so nothing you compute can delay a
frame or a keystroke. That is measured, not claimed: the
[demo on Why Gesso](/guide/why-gesso) busy-loops the main thread for three
seconds, and the copy in the render worker does not miss a 40 ms tick.

If your screen is mostly still, with occasional interaction, the single
thread was never your problem. The DOM is the better tool there and this
page will not argue otherwise.

## Is the screen a document?

A canvas has nothing for a crawler to read, nothing to select with the
browser's own selection, nothing for `view source`, `Ctrl+P` or a browser
extension, and it needs JavaScript to show anything at all. If the value
of your screen is being indexed and linked, an article, a marketing
page, documentation, a storefront's product pages, use the DOM. This
documentation site is HTML with Gesso embedded in it for exactly that
reason.

## Does it need to feel like the platform's forms?

Native inputs bring autofill, password managers, the mobile keyboard
that matches the field, and years of accessibility work. Gesso's own
inputs are good: they edit, compose through the IME, select, find, and
are announced to a screen reader with the right role and name. They are
not the platform's.

When a field must be the platform's, use `NativeInput`. It is a real
`<input>` that the shell places over a box in the layout, as a
[DOM island](/guide/dom-islands), so a password manager and the
browser's autofill fill it. A sign-in or a payment step inside an
application is fine. A product that is mostly forms is still better
served by the DOM: each island is main-thread DOM, one frame behind the
canvas while it scrolls, and islands are checked in Chrome only so far.

## Where it is at home

- **Desktop-class tools in a webview.** An Electrobun or Electron-style
  window is a webview, and a Gesso application inside one is the whole
  window: its own layout, its own text, its own controls, with the
  application logic in the process that owns the window rather than on
  a thread inside it. [Desktop windows](/structure/desktop-windows) is
  that arrangement, and what has and has not been run on it.
- **Dashboards and consoles over live data.** Tens of events a second
  indexed on the application worker while the render worker scrolls a
  virtualised list and draws a filter narrowing as it is typed.
- **Editors and simulations.** Anything where the work is the point and
  the frames must not know about it. Mockz, a design tool,
  [Calcwright](https://calcwright.app), an engineering worksheet, and
  [gessologic](https://gesso-logic.vercel.app/), a logic simulator whose
  CPU plays Pong while you rewire it, are this.

## What to use instead

| If your project is                         | Use                                    | Because                                                                   |
| ------------------------------------------ | -------------------------------------- | ------------------------------------------------------------------------- |
| A content site, a blog, documentation      | Astro, Next.js, or plain HTML          | Its value is being indexed, and the DOM is what crawlers and readers read |
| A form-heavy product page                  | React, Solid, Svelte or Vue on the DOM | Every field native; Gesso's DOM islands are for a few                     |
| One codebase for mobile and web            | Flutter                                | Gesso runs in a browser or a webview; it has no mobile runtime            |
| A screen that must work without JavaScript | Server-rendered HTML                   | A canvas is script or nothing                                             |
| A busy application with its own interface  | Gesso                                  | The interface never shares a thread with the work                         |

## What is proven, and what is not

Every figure Gesso claims is produced by a script in the repository, and
[What is measured](/guide/why-gesso#what-is-measured) names the script
behind each one. The
honest limits are on [What Gesso is](/guide/what-is-gesso#before-you-build-on-it):
Firefox and Safari are checked less than Chrome, no screen reader has
been run against it, and Windows desktop has not run this code. Read
those before you decide, because they are the part a landing page would
leave out.
