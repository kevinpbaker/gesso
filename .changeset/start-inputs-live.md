---
'gesso-framework': minor
---

`InspectionService.startInputs(anchorId, inputs)` starts a live component again from new inputs, the way `StartingInputs` starts a component when it is made. The component keeps its node and its state, and each input becomes the parent's again when the parent passes a new value for it. A preview (`previewInputs`) holds the input against the parent instead. A later call replaces the earlier one, and `null` gives every input back to the parent. A design tool's player uses it when a flow's next step shows the same screen with other inputs. The screen stays, so a sheet that the step closes plays its exit, a tour glides to the step's stop, and the sheet's own Close still works afterwards.
