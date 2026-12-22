# Where a component is used, by what each file imports (2026-12-21)

## Problem

The component catalog (`packages/vite-plugin/src/catalog.ts`) said a
component was used in every file that wrote a tag of its name. On
budsense-mockz (550 components):

- two components of one name (`LocationPickerModal` in the dashboard and
  in HighGuide, `InfoBanner`) were each said to be used wherever either
  was;
- a use under a namespace (`import * as C from './Pill'`, `<C.Pill />`,
  as every `*.examples.tsx` writes it) or an alias
  (`import { Pill as P }`, `<P />`) was not a use.

## Behaviour

A file uses a component when it writes a tag for what it imports from
the component's file: the name, an alias of it, or `<NS.Name>` under a
namespace import. Relative imports are followed (`./`, `../`, a folder's
`index`). A tag imported from somewhere the catalog cannot follow (a
package, an alias path) counts for the component of that name only when
exactly one component has it. A tag of a name the file does not import
is not a use. A file's own components are still left out of its uses.

## Tests

`catalog.spec.ts`: "counts a use for the component the file imports,
under a namespace or an alias too".
