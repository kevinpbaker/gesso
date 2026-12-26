---
'gesso-core': minor
'gesso-framework': minor
'gesso-electrobun': patch
---

Print a component, or save it as a PDF file. `exportPdf(<Invoice order={order} />)`, from `gesso-framework/export`, lays a component out on paper and cuts it into pages between lines and boxes. The file has sharp shapes and words that can be selected, searched and copied, in any font and script the screen can draw. `page`, `margin`, `landscape`, `scale`, `header` and `footer` say how the paper is used, and a list starts each of its parts on a new page.

`native.print(await exportPages(<Invoice order={order} />))` shows the print dialog with the same pages. A macOS desktop window has no print dialog, and answers `unsupported`.
