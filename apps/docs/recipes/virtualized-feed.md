---
description: 'Build an activity feed that grows at both ends: entries of different heights, newer ones that leave the reader in place, older ones loaded above without a jump, and a jump to the newest.'
---

# A virtualized feed

This recipe builds the activity feed of Juniper Ceramics' shop admin: orders, support messages, stock and class bookings, newest at the bottom. Entries wrap to different heights, newer ones arrive at the end, and older ones load above the reader without moving what they are reading. The feed mounts only the entries on screen.

<LiveExample id="recipefeed" height="380" />

Scroll into the middle of the feed and press **Show 3 new**: the entries under your eye stay where they are. Press **Load older**: ten entries arrive above, and you stay on the entry you were reading. **Jump to newest** goes to the bottom.

The feed is built on `LazyColumn` from [virtualization](/layout/virtualization), so read that page first. It is not built on the [LazyList](/components/lazy-list) component, because `LazyList` owns its scroll offset, and this screen must set the offset for the jump and for the older entries. For a list that nothing scrolls from outside, use `LazyList`: it also brings focus, the keyboard and selection.

## Each entry comes from its number

<<< @/src/examples/RecipeFeedExample.tsx#source

The screen holds no array of entries. Entry 1042 is worked out from the number 1042, from the sample world's orders, customers and classes. A real feed answers the same question from the pages of records it has fetched. The window asks for an index only when it mounts that row, so an entry that nobody looks at costs nothing.

`ESTIMATE` is the one number to choose with care. The window uses it for every entry that it has not measured. Here an entry is 50 px on one line and 66 px on two, so the estimate is 58 px. 120 entries at 58 px give a first scroll range of 6,960 px, and once the seven mounted entries are measured it is 6,928 px.

## The feed

<<< @/src/examples/RecipeFeedExample.tsx#feed

Two cells are the whole data source: `count`, and `first`, the number of the entry at index 0. Together they say what index _i_ means: entry `first + i`. A third cell, `at`, is the scroll offset, which the screen owns.

Nothing sets the height of an entry. The text wraps to the width of the list, and the window measures what it gets.

### Newer entries change only the count

**Show 3 new** adds to `count`. No index means a different entry, so the window keeps every mounted row and leaves the offset alone. The spec checks that the entry under the reader's eye stays on the same pixel.

### Older entries change what every index means

**Load older** sets `first` ten lower and `count` ten higher. Every index now means the entry ten places later, which a count cannot say. So `first` is also the list's `revision`: when it changes, the window renders the mounted rows again in place, against the new data.

A revision does not move the offset. Left alone, the same offset now shows the content ten entries earlier, and the reader's entry drops out of view. So `loadOlder` moves the offset with the content, by asking the window, which it got once through `windowRef`:

- `view.range.first` is the index at the top of the mounted window.
- `view.offsetOf(index)` is where an index sits in the content, mounted or not.
- The new offset is where that same entry is after the load (`anchor + OLDER`), plus how far past its top the reader was.

The reader stays within one entry of where they were: 32 px in the spec. It cannot be exact, because the ten new entries have never been mounted, so the window places them at the estimate. The rest settles as they are measured. When every entry has one fixed height and the estimate is that height, the offset moves by exactly the right amount.

The screen reads the window and does not drive it. The runtime owns everything else about it.

### The jump asks for more than there is

`view.totalExtent()` is the height that the window believes the whole feed to be, so `jumpToNewest` asks for an offset past the end. The engine clamps the offset to the content, and `scrollPosition` reports the offset where the list landed, which goes back into `at`. The screen never works out where the bottom is. The spec checks that the jump settles on the content height less the 220 px viewport, with the newest entry mounted.

A bound `scrollY` with `scrollPosition` writing back to it is the general way to own a scroll offset. [Overflow and scrolling](/layout/overflow-and-scrolling) covers it for any scroll container.

## What a screen reader hears

`LazyColumn` is a scroll container, not a control, so the rows set their own `role`, `posInSet` and `setSize`. They give the place in the whole feed: entry 41 of 130, not entry 3 of the 7 that are mounted. `setSize` is bound to `count`, so a mounted entry says the new length when the feed grows, without being rendered again. [Semantics](/access/semantics) explains what those props become.

The feed is reachable from the keyboard only because it scrolls: the entries take no focus and there is no selection. When the entries need those, use [LazyList](/components/lazy-list).

## Next

[Virtualization](/layout/virtualization) has the window in full: the estimate, the corrections and what a frame costs. [A table over 100,000 rows](/recipes/large-table) applies the same window to a sortable table.
