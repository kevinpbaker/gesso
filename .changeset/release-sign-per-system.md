---
'create-gesso-app': patch
---

The Electrobun template's release workflow checks a build's signature whenever it had signing credentials, so a hand-run **Release** proves signing and notarization before any tag. `ALLOW_UNSIGNED` can now name one system (`windows` or `macos`), so a tag can publish while Windows signing is not set up and the Mac build is still held to its Developer ID. The signing keychain also lets `codesign` in, which a self-hosted Mac runner needs.

The Windows build now gets through Hutch's bootstrap and its own unpacking: Windows' `tar` goes ahead of Git Bash's in every step that unpacks, and the launcher's path goes onto `GITHUB_PATH` in a form PowerShell can follow. The Windows arm64 build is gone, because Electrobun 2.0.1's bootstrap has no Hutch for it.
