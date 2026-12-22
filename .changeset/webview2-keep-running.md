---
'gesso-electrobun': minor
---

`keepWebView2Running(ffi)` keeps a Windows window's page running while it is hidden or covered, as `keepRunningWhenCovered` does on macOS. WebView2 slows a hidden page's timers to one a second, stops its frames, and counts a covered window as hidden, so an agent's calls crawled while the person's AI app was in front. Called before the first window is made, it sets `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` to Electrobun's own arguments (the same in 2.0.1 and 2.0.8) with Chromium's switches for a hidden page added, in the process's own environment through kernel32. It does nothing on macOS and Linux, and leaves a value the person set. Not yet run on a Windows computer.

`standardMenu` keeps the Mac's own items to the Mac. On Windows and Linux the first menu is File, ending with Quit, Window has Minimize alone, and Edit has no Paste and Match Style; before, Windows got an application menu with About, Hide, Hide Others and Show All, and Window's Zoom and Bring All to Front, which Electrobun does not do there. It takes the platform as a third argument, for a check on another system.
