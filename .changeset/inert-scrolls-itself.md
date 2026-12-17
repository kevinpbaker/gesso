---
'gesso-core': patch
'gesso-framework': patch
---

What is inside an `inert` subtree no longer scrolls the page around it. `ScrollService.scrollIntoView` moved every scroll container above its node, so a screen drawn small and `inert` in a list, with a `Tour` or a `TabBar` on it, scrolled that list as it was drawn. It now scrolls what is inside the subtree only. The `inert` node itself can still be brought into view, and a screen that is not `inert` scrolls what holds it as before.
