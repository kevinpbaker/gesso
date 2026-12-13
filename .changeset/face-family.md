---
'gesso-core': patch
'gesso-framework': patch
---

A declared font family can keep its faces under a name of their own, `faceFamily`, while text still names the family. CSS matches family names whatever their case, so a family `poppins` (an Adobe Fonts kit's) beside a `Poppins` of other files drew in either's faces; `{ family: 'poppins', faceFamily: 'poppins kit', fallback: ['Poppins', 'sans-serif'] }` draws `poppins` in its own faces and `Poppins` in its. The family's tabular twin is named from its face family.
