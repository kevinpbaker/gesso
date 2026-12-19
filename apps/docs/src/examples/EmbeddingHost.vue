<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue';
import { useData } from 'vitepress';
import { BehaviorSubject } from 'rxjs';
import { embedSurface, serve, type EmbeddedSurface } from 'gesso-framework/embed';
import ExampleWorker from '../exampleWorker?worker';
import { workerName } from '../still';
import { reloadOnStaleWorker } from '../../.vitepress/theme/embeddedApp';
import { OrderSearch } from './OrderSearchContract';

/**
 * The embedding page's own demo: a page that is not Gesso's, with its
 * own search field and its own detail line, and a Gesso order list
 * mounted into one element of it with `embedSurface`.
 *
 * The field's text is served to the list as the `OrderSearch` channel's
 * view, from this thread, and the list's Open comes back as a command
 * that this page handles. Nothing else connects the two.
 */
const { isDark } = useData();
const host = ref<HTMLElement | null>(null);
const query = ref('');
const opened = ref<string | null>(null);
const served = new BehaviorSubject('');
let surface: EmbeddedSurface | undefined;

watch(query, text => served.next(text));
watch(isDark, dark => surface?.setColorScheme(dark ? 'dark' : 'light'));

onMounted(() => {
  if (!host.value) {
    return;
  }
  surface = embedSurface(host.value, {
    renderWorker: () => reloadOnStaleWorker(new ExampleWorker({ name: workerName('embedding') })),
    colorScheme: isDark.value ? 'dark' : 'light',
    channels: [serve(OrderSearch, { view: { query: served }, commands: { open: id => (opened.value = id) } })]
  });
});

onUnmounted(() => surface?.dispose());
</script>

<template>
  <div class="embedding-host">
    <div class="embedding-host-bar">
      <label class="embedding-host-label">
        Find an order
        <input v-model="query" class="embedding-host-input" type="search" placeholder="Name or order number" />
      </label>
      <span class="embedding-host-opened">{{ opened === null ? 'No order open' : `Order ${opened} is open` }}</span>
    </div>
    <div ref="host" class="embedding-host-surface" />
  </div>
</template>

<style scoped>
.embedding-host {
  margin: 16px 0;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  overflow: hidden;
}

.embedding-host-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  padding: 10px 12px;
  background: var(--vp-c-bg-soft);
  border-bottom: 1px solid var(--vp-c-divider);
  font-size: 14px;
}

.embedding-host-label {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--vp-c-text-1);
}

.embedding-host-input {
  width: 200px;
  max-width: 100%;
  padding: 4px 8px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  background: var(--vp-c-bg);
  color: var(--vp-c-text-1);
}

.embedding-host-opened {
  color: var(--vp-c-text-2);
}

.embedding-host-surface {
  height: 300px;
}
</style>
