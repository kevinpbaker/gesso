---
'gesso-core': minor
---

Pictures and SVG files are fetched through a bounded queue (`FetchQueue`): at most 16 open at once per thread and 4 to one host, at low fetch priority, 20 s each, pictures on screen first. A screen of thousands of pictures against a stalled server used to open a request for each, until Chrome failed every request of the page with `net::ERR_INSUFFICIENT_RESOURCES`; and pictures stalled on the page's own server held all 6 of Chrome's connections to it, so the page's own requests (an agent's tool calls) waited behind them. A picture whose node is removed before it lands is cancelled, and an `Image` whose picture times out or cannot reach its server says so in `srcFailed` and tries again later, from 5 s up to every 60 s. New: `FetchQueue` (with `perHost`), `FetchTimeoutError`, `sharedFetchQueue`, `hostOf`, the `queue` option of `DefaultImageResolver` and `DefaultSvgResolver`, the optional `ImageResolver.prioritize`, and `imageSource`'s `retry`.
