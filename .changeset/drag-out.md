---
'gesso-core': minor
'gesso-framework': minor
'gesso-electrobun': minor
---

Things can be dragged out of an application, into another one or a folder.

`dragOut` goes on the element, with what is carried: text, HTML, a link, files, or a function that answers with them.

```tsx
<text text={order.id} modifiers={[dragOut({ data: { text: order.id, url: orderUrl(order) } })]} />

<box modifiers={[dragOut({ data: async () => ({ files: [{ name: 'Sales.csv', bytes: await exportSales() }] }) })]} />
```

Text and links leave every browser and desktop window. Files leave a desktop window on macOS and Windows, as many as you like, and one at a time on Linux; Chrome and Edge take one file on macOS and Windows, and a picture leaves every browser. `onEnd` hears what became of it, and `payload` lets your own `dropTarget`s take the same drag.

In a desktop app, pass Electrobun's `ffi` to `electrobunNative` for files on macOS and Windows, as the template does.

If you wrote a `NativeHost` of your own, it has two more requests to answer, `stageFiles` and `dragFiles`, and one more capability, `dragFiles`.
