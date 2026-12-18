---
'gesso-framework': minor
---

An application that designs in several themes can name them for an agent. `DesignThemes` (what `renderThemesWith` returns) takes `named`, each theme by its name with a light side and maybe a dark one, and `drawn`, the name of the one `light` and `dark` belong to. `render_frame` and `tokens_view` then take `theme: "Ink"` for that theme's light side, or `"Ink dark"`, in any case, and say the name in their answer ("in the Paper light theme"). A name the design does not have is refused with the names it has. `designedThemeProblem` says why a `theme` names nothing, and `designedTheme` gives the colour scheme it draws in as `scheme`.
