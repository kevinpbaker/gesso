---
'gesso-core': patch
'gesso-framework': patch
---

`exportPdf` and `exportPages` could leave out part of a document without saying so. The rest of a picture, a chart or a gradient taller than a page was dropped when anything followed it: a picture of 2,500 pixels with a caption under it lost about 1,500 of them. Now everything drawn is on a page.

Also in where pages are cut:

- Two columns whose lines are at different heights could leave the first page almost empty and cut lines of text in half. Each line now goes whole on the page it fits on.
- A header or footer that is taller on a later page than on the first was drawn over the body. The body now has the room the tallest one leaves, on every page.
- A page with nothing on it is left out.
- A document taller than the 1,000,000 pixels that are laid out is still cut off there, and `errors` now says so.
