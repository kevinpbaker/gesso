---
'gesso-core': minor
'gesso-framework': patch
---

A frame that only scrolls no longer reads every flow layout listener (`measureFlow`, `onFlowLayout`). A scroll changes no node's place in the layout, but the notifier read each listener's record on every frame to find that only the scrolled list had changed: a few hundred reads a frame on a long Calcwright worksheet. `LayoutEngine.flowVersion` now changes with every record box written, shifted, made or dropped, and `LayoutEngine.takeScrolled` names the containers whose offset changed. When the version is the one of the last walk, `LayoutNotifier.notify` reads only those containers and the nodes given their first listener since.
