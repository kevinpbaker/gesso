<script setup lang="ts">
import { ref } from 'vue';

/**
 * The landing page hero's one control: block this page's main thread
 * for three seconds, while the live example beside it keeps running.
 *
 * It sits outside the canvas on purpose. The block has to run on the
 * page's thread, and the example lives in a render worker, so the
 * button that starts it is page HTML, as `ThreadDemo.vue`'s is.
 *
 * Two things are worth knowing:
 *
 *  - **The label changes before the thread stops.** Two animation
 *    frames pass first, so the "blocked" state is painted. Once the
 *    loop starts, nothing on the page's thread paints again.
 *  - **The bar under the label drains on the compositor.** It is a
 *    CSS transform animation, which browsers run off the main thread,
 *    so it counts the three seconds down while everything else in the
 *    page's HTML is frozen. Pointer input is still read on the main
 *    thread, so presses made during the block reach the canvas when it
 *    ends.
 */
const BLOCK_MS = 3000;

const blocking = ref(false);

function blockMainThread(): void {
  if (blocking.value) {
    return;
  }
  blocking.value = true;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      const until = performance.now() + BLOCK_MS;
      while (performance.now() < until) {
        // Deliberately nothing: a long synchronous computation, seen from outside.
      }
      blocking.value = false;
    });
  });
}
</script>

<template>
  <div class="hero-block" :class="{ 'hero-block-on': blocking }">
    <button type="button" :disabled="blocking" :aria-pressed="blocking" @click="blockMainThread">
      <span class="hero-block-label">
        {{ blocking ? 'Main thread blocked. The app keeps running.' : 'Block the main thread for 3 s' }}
      </span>
      <span class="hero-block-bar" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.hero-block {
  display: flex;
}

.hero-block button {
  position: relative;
  overflow: hidden;
  padding: 8px 14px;
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  color: var(--vp-c-text-1);
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  cursor: pointer;
  transition:
    background-color 0.15s,
    border-color 0.15s;
}

.hero-block button:hover:not(:disabled) {
  background: var(--vp-c-default-soft);
  border-color: var(--vp-c-brand-1);
}

.hero-block button:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
}

.hero-block-on button {
  cursor: progress;
  border-color: var(--vp-c-brand-1);
}

.hero-block-bar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 3px;
  background: var(--vp-c-brand-1);
  transform: scaleX(0);
  transform-origin: left;
}

.hero-block-on .hero-block-bar {
  animation: hero-block-drain 3s linear forwards;
}

@keyframes hero-block-drain {
  from {
    transform: scaleX(1);
  }
  to {
    transform: scaleX(0);
  }
}
</style>
