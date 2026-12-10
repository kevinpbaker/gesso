---
'gesso-core': patch
'gesso-framework': patch
---

A surface's zoom draws its layers and tiles again less often while it moves and pauses, and sharp once it rests. Each pause of a zoom used to draw every frame on the board again, and every tile in view, at the exact scale it stopped at. While a zoom moves or pauses, layers and tiles are now kept at steps of a quarter octave, counted from a zoom of 1. A pause in the step they were kept at draws nothing. Zoomed out, a layer is shrunk from the larger pixels it already has rather than walked again, a first level of detail. Once the zoom has held still for 500 ms with the page no longer moving it, layers and tiles are drawn again at the scale itself, as sharp as before. The page samples a layer from its own pixels for a shrink of up to an eighth of an octave, rather than mixing in the next mipmap. On a board of 90 screens in Chromium, a 3 s zoom out walked 42 layers rather than 80 and shrank 66, and a zoom out and back in with pauses walked 291 rather than 468.
