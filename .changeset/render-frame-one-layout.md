---
'gesso-framework': patch
---

`renderFrame` lays its tree out once. The runtime it made laid the tree out cold as it was built, then its first frame laid it out again in full, because building had left every node marked dirty. On the heaviest screen of a mock board that second pass was about 12 ms of an 80 ms frame. The picture is the same. `GessoRuntimeOptions.layoutOnFirstFrame` gives the same to any host that runs a frame straight after `start()`.
