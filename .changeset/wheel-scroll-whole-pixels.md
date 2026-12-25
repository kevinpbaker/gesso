---
'gesso-framework': patch
---

A wheel notch over a container the page scrolls goes the whole way on a slow machine. When the worker's frames came more than 150 ms apart, the page reported the camera stopped between two steps, placed on whole pixels, and the scroll took that rounding for someone else moving the container and stopped: 31 px into a 120 px notch. A write within two layout pixels of where the scroll put the container no longer stops it.
