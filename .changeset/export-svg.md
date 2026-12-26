---
'gesso-core': minor
'gesso-framework': minor
---

Save a component as an SVG file. `exportSvg(<Plan rooms={rooms} />, { width: 800 })`, from the new `gesso-framework/export`, lays the component out off screen and writes what the canvas draws as shapes and text: sharp at any size, with words that can be selected, your loaded fonts and the pictures inside. `text: 'shapes'` turns letters into outlines for a program without the fonts. An application that does not import it carries none of it.

`renderFrame` takes `transparent`, which leaves out the background behind the component.
