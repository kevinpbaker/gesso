---
'gesso-components': minor
'gesso-framework': minor
---

`Tour` takes `blocks` (`outside`, the default; `all`, which takes presses on the target too, for a step that only explains it; `none`, a dim that is only a picture), a hole `radius`, both for the tour or per step, and a `dim` colour. The hole's radius glides with the hole. While the dim takes presses, the card is modal and controls the target, and `ui_snapshot` leaves what a modal record controls in reach: an agent's outline of a tour lists the card and the lit element, not the page under the dim. What the card controls may be a plain row with no semantics of its own: a `UiHost` with `within` (Gesso's runtime has it) keeps the records inside that row in reach. `reachableRecords` is exported from `gesso-framework/agent`, so a tool that reads a screen in its own words leaves out the same records. HighGuide's walkthroughs block clicks on the target for the steps that only explain it, round a chip's hole, and dim in black at 0.7.
