import { createApp } from 'gesso-framework';

/** The page half of the probe: the app, rendered by a real worker. See `worker.tsx`. */
createApp({
  renderWorker: () =>
    new Worker(new URL('./worker.tsx', import.meta.url), {
      type: 'module',
      name: `lift-probe:${new URLSearchParams(location.search).get('stage') ?? 'page'}`
    }),
  history: { mode: 'memory' }
}).mount('#app');
