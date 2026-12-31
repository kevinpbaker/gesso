---
'gesso-core': minor
'gesso-framework': minor
---

In Safari, and in a WebKit web view on a Mac, the browser itself scrolls a list the page scrolls (`pageScroll`). Its tiles are in a scroll box of the page's own, under the app's canvas, so macOS moves it at the display's rate, with its own momentum, also while the page is busy. The worker paints ahead of it, the way it goes. A list that hands the wheel on from its end, that zooms, that has no solid ground, or that another surface is over is drawn as before, as is every list in another browser and with touch. A `wheel` listener of the page's own, on the window or on what holds the canvas, makes the browser wait for the page at each step: add one only while it is needed.
