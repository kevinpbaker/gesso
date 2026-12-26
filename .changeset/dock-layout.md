---
'gesso-components': minor
---

`DockLayout` holds panels that the reader arranges. A tab is dragged onto other tabs to join them, to a side of a group to split it, or to an edge to take the whole side, and dividers resize what is between them. A tab's menu and the arrow keys do the same without a pointer. Where the panels are is plain data to save and give back (`dockRow`, `dockColumn`, `dockTabs`, `reviveDock`), and a panel keeps its text, scroll and state wherever it is moved.
