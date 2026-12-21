---
'create-gesso-app': patch
---

The Electrobun template moves to Electrobun 2.0.8 and the Hutch it pairs with (0.31.0), and its release workflow builds for Intel Macs again: a sixth runner, `macos-15-intel`, makes `macos-x64-<App>.dmg` with its own update feed, signed and notarized like the Apple silicon one. The Mac update check in `src/main/updates.ts` reads the staged-update record Electrobun 2.0.8 writes.
