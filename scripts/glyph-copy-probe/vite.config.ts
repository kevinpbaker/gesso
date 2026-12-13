import { defineConfig } from 'vite';

/** Cross-origin isolated, so `performance.now()` resolves to microseconds rather than 100 µs. */
export default defineConfig({
  server: {
    headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' }
  }
});
