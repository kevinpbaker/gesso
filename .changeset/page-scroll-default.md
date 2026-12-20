---
'gesso-core': minor
'gesso-framework': minor
---

Every `ScrollView` is page scrolled by default. The page scrolls it on its own frame, so a busy render worker no longer holds the scroll back. The builder now decides this as it builds each view: the view's own `pageScroll`, else the nearest ancestor's new `pageScrollDefault` property, else `pageScrollByDefault`, which is now on. `pageScrollDefault={false}` on a box keeps every view under it in the worker. `LazyColumn`, `LazyRow`, `LazyGrid` and `VirtualSheet` are unchanged.

The box that holds a page-scrolled view's children is the builder's, and the tree is shown without it. The devtools tree, `InspectionService.nodesAt` and the nodes under the pointer list the view's children directly under the view. Code that walks nodes with `firstChild`, `nextSibling` and `parent` finds the box. `shownChildren`, `shownParent` and `isImplicitNode` walk past it.
