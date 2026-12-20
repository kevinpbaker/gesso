---
'gesso-framework': minor
'gesso-components': minor
---

Named pictures can be drawn on a picture worker. `definePictures` names the picture components, `pictureRoot` is the picture worker's entry, and `createApp({ pictureWorker })` starts it beside the render worker with a channel between them. `Picture` asks for one by name when it is in view, at its size in device pixels, in the theme, scheme and fonts where it is shown. It keeps drawn pictures within `PICTURE_MEMORY_BUDGET`. With no picture worker, `renderRoot(App).usePictures` lets the render worker draw them itself, one picture per task.
