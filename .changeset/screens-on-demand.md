---
'gesso-framework': minor
---

A route can load its screen when it is first opened: `route({ path, load: () => import('./Reports'), pending, failed })`. `pending` is drawn until the screen is here, and `failed` receives the `error` and a `retry` when it does not load or its body throws. The screens in a nested route load side by side, a loaded screen is kept, and `RouterService.preload(route)` fetches one ahead. An app starts without the screens nobody has opened. `RouteOptions` is now a type rather than an interface.
