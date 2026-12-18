---
'gesso-core': patch
---

The text boundaries make their two `Intl.Segmenter`s the first time a caret, a word or a grapheme is asked for, not as `gesso-core` loads. The first segmenter starts the engine's language data: 6.3 ms of a render worker's 10.7 ms of evaluation in Chrome. Once the agent's tools no longer format numbers as they load, a worker drawing a line of ASCII text evaluates in 2.8 ms instead of 9.1 in Chrome, and draws its first frame at 62.1 ms instead of 69.2. A page whose first frame needs a segmenter pays the same as before, in that frame; one that does not pays about 6.4 ms at its first caret or word move. Boundaries are unchanged.
