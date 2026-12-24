---
'gesso-framework': minor
---

`renderRoot(App).capture(scale?)` answers with the window as last drawn, as a PNG, with what the page draws under the app's canvas in it. For an application that keeps a picture of itself, such as an editor that shows its last board while the next one loads. Before, only an agent's `ui_screenshot` could take one.
