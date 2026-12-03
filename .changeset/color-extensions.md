---
'gesso-core': patch
---

A project can now add its own colour tokens to a theme. Declare them on `UiColorExtensions`, as you already do for `UiTypographyExtensions` and `UiShapeExtensions`, and a theme's `colors` accepts them, every colour prop takes the name, and dark and high-contrast themes resolve and adjust them like the built-in ones. `UiTheme.colors`, `typography` and `shapes` are now typed `UiThemeColors`, `UiThemeTypography` and `UiThemeShapes`, which include the declared extensions. `UiThemeTouch.typography` now accepts extension text styles too, where it used to reject them. New exports: `UiColorExtensions`, `UiColorName`, `UiThemeColors`, `UiThemeTypography`, `UiThemeShapes` and `isColorName`.
