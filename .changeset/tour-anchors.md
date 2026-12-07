---
'gesso-components': minor
---

`Tour` steps can point at an element by name. Give the element `modifiers={[tourAnchor('quality-filters')]}`, wherever it is drawn, and the step `target: 'quality-filters'`: no ref is passed down from the screen. A tour takes the holder of the name nearest to it in the tree, so a screen drawn twice, as a design tool's board draws a walkthrough's steps, points each copy's tour at its own copy's elements. `toursUnder(root)` reads the tours under a node as plain data (steps, anchor names, side, padding, the step shown), with each step's target, the card as shown and where the `Tour` is drawn, for a design tool. Mockz's HighGuide walkthrough needed about 25 changed lines in two shared components to pass refs down to its targets.
