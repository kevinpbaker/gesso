---
'gesso-framework': patch
---

A `batch` that holds thousands of computeds works them out without running out of stack. Each computed it worked out could read another, and that read started working out every held computed again, one level deeper each time: Calcwright opening a worksheet of a few hundred regions threw "Maximum call stack size exceeded" from a region's computed. A read while the held computeds are being worked out now brings just itself up to date, which it did already.
