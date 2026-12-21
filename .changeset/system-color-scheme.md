---
'gesso-electrobun': minor
'create-gesso-app': patch
---

`systemColorScheme()` in `gesso-electrobun/desktop` reads the desktop's own light or dark setting in the main process and follows it, for `createDesktopApp({ colorScheme })`. On Linux it asks the freedesktop portal, then GNOME's settings, then the GTK theme's name, and hears changes from the portal; on macOS and Windows it reads the system setting every five seconds. A WebKitGTK window reported light on a desktop made dark through the portal, because WebKitGTK follows the GTK theme only. The Electrobun scaffold now starts in the desktop's appearance and follows it.
