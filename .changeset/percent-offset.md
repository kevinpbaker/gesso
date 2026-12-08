---
'gesso-core': patch
---

`percent(value, offset)` adds `offset` pixels to a percentage once it is resolved: `percent(100, 32)` is CSS's `calc(100% + 32px)`, `percent(50, -8)` its `calc(50% - 8px)`. It works wherever a percentage does, in sizes, offsets, grid tracks and gradient stops, and a layout explanation shows it as written ("100% + 32"). Without a definite base it behaves as `auto`, as any percentage does. A popover that overhangs its anchor row by 16 on each side is `left: -16, width: percent(100, 32)`, with no measuring and no wrapper.
