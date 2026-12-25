---
'gesso-core': patch
---

A rounded overflow clip whose corners come to 1 pixel of the canvas or less keeps Chrome's hard clip, and its corners are no longer read back and blended. A board zoomed far out draws its mocks into tiles at a few hundredths of their size, where a card's 12 px corner is under a pixel, and a stepped zoom over 90 screens blended 55,880 such corners in five seconds, 95% of them 2 px across or less. Wider corners are blended as before, those of 2 px too: the hard clip cuts a whole pixel out of one, which shows.
