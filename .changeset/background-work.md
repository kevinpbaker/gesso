---
'gesso-framework': minor
---

Work between frames runs in slices, after the frames and the inputs. The runtime has a background queue (`BackgroundWork`): each job does a piece of its work up to a deadline and says whether it has more, the most urgent first (`BackgroundPriority`), and the thread is given back between pieces, so an input or a frame that arrived meanwhile runs before the next one. Nothing runs while a frame is armed. While frames are coming a slice ends before the next frame is due, from the display's period as the frames show it; when they have stopped a slice is at most 8 ms. The renderer's work ahead (`prepareAhead`) is one such job. An application posts its own with `ctx.inject(BackgroundWorkService).post(job)`.
