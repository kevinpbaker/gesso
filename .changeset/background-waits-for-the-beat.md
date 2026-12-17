---
'gesso-framework': patch
---

Background work no longer sets timers for a time already past. When frames had just stopped and the next refresh was too close for a slice, the queue waited for the refresh after the last frame even when that one had gone by, and asked for 0 ms timers one after another until the next. It now waits for the next refresh, as the slice's deadline already counted it, and starts 2 ms after it, the time kept for a frame that comes then. Over 20,000 simulated runs, timers fell from 466,000 to 61,000; the work done is the same.
