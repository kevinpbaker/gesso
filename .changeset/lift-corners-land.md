---
'gesso-core': patch
'gesso-framework': patch
---

A motion lift lands on the frame it played. The page cuts a lift's rounded clips as the worker's tiles and kept pixels do: by their boxes on whole pixels, and in each corner through the rounded box's coverage where it falls, off the pixel grid. It no longer rounds that box to whole pixels and cuts it hard. A `rasterize` subtree in a surface's content draws its rounded clips and opacity groups into its kept pixels as seen ones; before, it cut them hard and dropped the groups, because the content is walked under a clip that lets nothing through. On the lift probe's device at a scale of 0.61, the pixels more than 16 levels from the played frame went from 41 to 6 on the page's stage, from 22 to 14 on the worker's, and from 35–41 to 0 on both kept stages.
