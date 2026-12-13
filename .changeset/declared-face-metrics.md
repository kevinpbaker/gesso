---
'gesso-core': patch
'gesso-framework': patch
---

A declared font face can say how far it reaches above and below the baseline, as CSS `ascent-override` and `descent-override` do: `{ source, weight: 400, ascentOverride: '140.4%', descentOverride: '32.6%' }`. Lines are laid out and text placed in those metrics in every engine, WebKit's canvas included, which ignores the descriptors; Chrome is given them too. For a build of a font whose vertical metrics differ from the file the application has (an Adobe Fonts kit's Anton reaches 140.4% above the baseline, Google's 117.65%). `declaredFontMetrics` in gesso-core looks them up for a family, weight, style and size, picking the face as CSS font matching does.
