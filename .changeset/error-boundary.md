---
'gesso-framework': minor
---

`ErrorBoundary` draws a fallback in place of its children when something in them fails to build, and the rest of the screen goes on: a component whose body throws, a stream of children that throws or fails, and a stream bound to a property, or handed to a component, that fails. The fallback receives the error and a `retry` that builds the children again from nothing. `onError` still hears each failure, the nearest boundary takes it, and a boundary adds no box to the layout.

```tsx
<ErrorBoundary fallback={({ retry }) => <Button label="Try again" onClick={retry} />}>
  <Orders />
</ErrorBoundary>
```
