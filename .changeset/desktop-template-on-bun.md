---
'create-gesso-app': minor
'gesso-electrobun': patch
---

A desktop project made with the Electrobun template runs its main process on Bun, which is Electrobun's default. It ran on Cottontail, which Electrobun calls experimental. To move a project you already have, change `electrobun.config.ts`:

```ts
build: {
  mainProcess: 'bun', // was 'cottontail'
  bun: { entrypoint: 'src/main/index.ts' } // was `cottontail: { … }`
}
```
