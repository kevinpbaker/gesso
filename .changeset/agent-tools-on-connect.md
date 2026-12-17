---
'gesso-framework': patch
---

A render worker loads the tools an AI agent calls when an agent connects, not before the first frame. A worker that draws one `Text` is 237 kB gzipped instead of 259 when built from the sources, and 277 instead of 288 from the published packages. Its code evaluates in 31 ms instead of 34 in Chrome. What an agent asks while the tools load is answered once they have, in order, and a load that fails is reported as an error of the app and to the agent. Building a tool's description no longer starts the engine's number formatting.
