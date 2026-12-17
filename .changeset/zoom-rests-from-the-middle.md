---
'gesso-core': patch
---

When a zoom of a `surface` board pauses or comes to rest, its `rasterize` subtrees are drawn sharp a few a frame, from the middle of the view outwards, and each frame walks the board once. Before, a frame walked the whole board again for every subtree that still waited, and shrank all that a zoom out needed at once. On a board of 60 cards, the longest frame of the render worker fell from 85 to 22 ms when a zoom out paused and from 95 to 26 ms when it came to rest in WebKit, and from 77 to 20 and from 46 to 25 ms in Chrome; on a board of 6 large cards, from 85 to 21 ms in WebKit and from 77 to 30 ms in Chrome, over more frames of 17 to 27 ms. The cards in the middle are sharp first, and the last as soon as before, give or take 0.1 s. What waits now keeps waiting through a frame for something else, which before could leave it soft: after a zoom in came to rest, the cards were drawn again at the zoom itself in 14 of 36 gestures before and 35 of 36 now.
