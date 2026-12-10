---
'gesso-framework': patch
---

A surface's camera pan, by the wheel or by dragging, shows the input sooner. To keep each frame's step even, the page compositor showed the pan as the input was a little before the frame, as far back as the newest event could be old (about 9 ms by wheel and 6 by drag at 165 Hz). While the input is still coming, it now reads up to 8 ms nearer the frame, and continues the path along the line through the last 40 ms of events where no event has arrived yet. Measured with `pnpm bench:latency --onscreen` on a 165 Hz display, a board pan by trackpad shows the input 15–20 ms after it rather than 30 (Chromium), and by drag 6 ms rather than 15. Steps stay as even as before. When a hand stops dead, the camera passes the stop by up to 8 ms of the motion, then eases back. When the motion slows first, as hands do, the overshoot is about 1.5 px. The camera still ends exactly where the input did.
