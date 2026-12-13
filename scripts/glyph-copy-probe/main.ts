/**
 * Batched glyph copy probe, in a real browser.
 *
 * Runs today's `WebGPUGlyphPages` (one copy per flush and page) beside
 * `PerGlyphPages`, a verbatim copy of the one it replaced (one copy per
 * glyph), on the same device:
 *
 * 1. Pixels: both fill their own atlas with the same runs (sizes,
 *    weights, italics, colours, dpr 1 and 2, every subpixel phase,
 *    right-to-left Arabic, emoji), over many flushes and with pages
 *    cleared, and every page texture is read back and compared byte for
 *    byte.
 * 2. Cost: per flush of N new glyphs (a new colour each rep), the
 *    render-thread time of `flush()` and the time until the queue says
 *    the work is done. Medians over the reps, interleaved so both paths
 *    see the same GPU-process load.
 *
 * Results land on `window.__glyphCopyProbe`. Serve with
 * `pnpm exec vite scripts/glyph-copy-probe --port 5195` and open
 * `http://localhost:5195/?reps=40`.
 */
import { WebGPUGlyphAtlas } from '../../packages/core/src/rendering/webgpu/WebGPUGlyphAtlas.ts';
import { WebGPUGlyphPages } from '../../packages/core/src/rendering/webgpu/WebGPUGlyphPages.ts';
import type { TexturedPipeline } from '../../packages/core/src/rendering/webgpu/WebGPUPipeline.ts';
import { PerGlyphPages } from './PerGlyphPages.ts';

const params = new URLSearchParams(location.search);
const REPS = Number(params.get('reps') ?? '40');
const status = document.getElementById('status')!;
const say = (text: string): void => {
  status.textContent = text;
};

type Pages = WebGPUGlyphPages | PerGlyphPages;
type PagesClass = typeof WebGPUGlyphPages | typeof PerGlyphPages;
const NO_PIPELINE = {} as TexturedPipeline;

const RUNS: { font: string; size: number; color: string; text: string; rtl?: boolean; lang?: string }[] = [
  { font: '13px system-ui', size: 13, color: '#16181d', text: 'Sphinx of black quartz, judge my vow' },
  { font: '600 16px system-ui', size: 16, color: '#f5f5f5', text: 'The quick brown fox 0123456789' },
  { font: 'italic 24px Georgia', size: 24, color: '#b3261e', text: 'ffjord fyfa Wavy italic jj' },
  { font: '11px ui-monospace', size: 11, color: 'rgba(22, 24, 29, 0.6)', text: '{ "a": [1, 2, 3] } => ok' },
  { font: '20px system-ui', size: 20, color: '#22c55e', text: 'ägÿ Ünïcödé ñ çé ß' },
  { font: '18px system-ui', size: 18, color: '#808080', text: 'مرحبا بالعالم؟', rtl: true, lang: 'ar' },
  { font: '22px system-ui', size: 22, color: '#000', text: '🙂🇨🇦1️⃣👍🏽' },
  { font: 'bold italic 14px serif', size: 14, color: '#3b82f6', text: 'Bold italic overhang fff' }
];

async function deviceWithReadback(): Promise<GPUDevice> {
  const adapter = await navigator.gpu.requestAdapter();
  const device = await adapter!.requestDevice();
  // The pages create textures without COPY_SRC; the probe needs it to
  // read them back. Nothing else about the texture changes.
  const create = device.createTexture.bind(device);
  device.createTexture = (descriptor: GPUTextureDescriptor): GPUTexture =>
    create({ ...descriptor, usage: descriptor.usage | GPUTextureUsage.COPY_SRC });
  return device;
}

function segments(text: string): string[] {
  return [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map(part => part.segment);
}

/** The same allocations, in the same order, whichever pages drain them. */
function fillRuns(atlas: WebGPUGlyphAtlas, pages: Pages, dpr: number, flushEvery: number): void {
  const measure = new OffscreenCanvas(8, 8).getContext('2d')!;
  let sinceFlush = 0;
  for (let pass = 0; pass < 3; pass++) {
    for (const run of RUNS) {
      atlas.beginFrame();
      const style = atlas.styleFor(run.font, run.color, run.size, dpr, run.rtl ?? false, run.lang ?? '');
      measure.font = run.font;
      for (const cluster of segments(run.text)) {
        if (cluster === ' ') continue;
        atlas.slotFor(style, cluster, measure.measureText(cluster).width, pass);
      }
      if (++sinceFlush >= flushEvery) {
        pages.flush();
        sinceFlush = 0;
      }
    }
  }
  pages.flush();
}

async function readPages(device: GPUDevice, atlas: WebGPUGlyphAtlas, pages: Pages): Promise<(Uint8Array | null)[]> {
  const textures = (pages as unknown as { textures: (GPUTexture | null)[] }).textures;
  const size = atlas.pageSize;
  const out: (Uint8Array | null)[] = [];
  for (let page = 0; page < atlas.pageCount; page++) {
    const texture = textures[page];
    if (texture === undefined || texture === null) {
      out.push(null);
      continue;
    }
    const buffer = device.createBuffer({
      size: size * size * 4,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
    });
    const encoder = device.createCommandEncoder();
    encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow: size * 4 }, [size, size]);
    device.queue.submit([encoder.finish()]);
    await buffer.mapAsync(GPUMapMode.READ);
    out.push(new Uint8Array(buffer.getMappedRange()).slice());
    buffer.destroy();
  }
  return out;
}

async function pixels(): Promise<unknown> {
  const device = await deviceWithReadback();
  const cases = [
    { name: 'dpr 2, 1024 px pages, a flush per run', dpr: 2, pageSize: 1024, maxPages: 8, flushEvery: 1 },
    { name: 'dpr 1, 1024 px pages, a flush per 3 runs', dpr: 1, pageSize: 1024, maxPages: 8, flushEvery: 3 },
    { name: 'dpr 2, 256 px pages, 3 kept (pages cleared)', dpr: 2, pageSize: 256, maxPages: 3, flushEvery: 1 },
    { name: 'dpr 2, one flush for everything', dpr: 2, pageSize: 1024, maxPages: 8, flushEvery: 1000 }
  ];
  const out: Record<string, unknown> = {};
  for (const test of cases) {
    say(`pixels: ${test.name}`);
    const readbacks: (Uint8Array | null)[][] = [];
    const counts: Record<string, number> = {};
    for (const Impl of [PerGlyphPages, WebGPUGlyphPages] as PagesClass[]) {
      const atlas = new WebGPUGlyphAtlas({ pageSize: test.pageSize, maxPages: test.maxPages });
      const pages = new Impl(device, NO_PIPELINE, atlas);
      fillRuns(atlas, pages, test.dpr, test.flushEvery);
      readbacks.push(await readPages(device, atlas, pages));
      counts[Impl.name] = pages.uploads;
      counts[`${Impl.name} copies`] = (pages as { copies?: number }).copies ?? pages.uploads;
      pages.dispose();
    }
    const [before, after] = readbacks;
    let differing = 0;
    let maxDiff = 0;
    let inked = 0;
    for (let page = 0; page < Math.max(before.length, after.length); page++) {
      const a = before[page];
      const b = after[page];
      if (a === null || b === null || a === undefined || b === undefined) {
        if ((a ?? null) !== (b ?? null)) differing = -1;
        continue;
      }
      for (let i = 0; i < a.length; i++) {
        if (a[i] !== 0) inked++;
        const diff = Math.abs(a[i] - b[i]);
        if (diff !== 0) {
          differing++;
          maxDiff = Math.max(maxDiff, diff);
        }
      }
    }
    out[test.name] = { pages: before.length, inkedBytes: inked, differingBytes: differing, maxDiff, ...counts };
  }
  device.destroy();
  return out;
}

async function cost(): Promise<unknown> {
  const device = await deviceWithReadback();
  const text = [...'Track number 0123456789 Sphinx of black quartz'].filter(c => c !== ' ');
  const variants: { name: string; Impl: PagesClass; grown: boolean }[] = [
    { name: 'one copy per glyph (before)', Impl: PerGlyphPages, grown: false },
    { name: 'one copy per flush (after)', Impl: WebGPUGlyphPages, grown: false },
    { name: 'one copy per flush, scratch grown to a page', Impl: WebGPUGlyphPages, grown: true }
  ];
  const out: Record<string, unknown> = {};
  for (const count of [1, 8, 30]) {
    say(`cost: ${count} glyphs a flush`);
    const clusters = text.slice(0, count);
    const state = variants.map(variant => {
      const atlas = new WebGPUGlyphAtlas({ maxPages: 8 });
      const pages = new variant.Impl(device, NO_PIPELINE, atlas);
      if (variant.grown) {
        // A first frame that fills a page leaves the scratch canvas a page big.
        const style = atlas.styleFor('14px system-ui', '#123456', 14, 2);
        for (let i = 0; i < 700; i++) atlas.slotFor(style, String.fromCodePoint(0x4e00 + i), 14, 0);
        pages.flush();
      }
      return { variant, atlas, pages, flush: [] as number[], done: [] as number[], copies: 0 };
    });
    for (let rep = 0; rep < REPS + 5; rep++) {
      const color = `#${((rep * 2654435761) >>> 8).toString(16).padStart(6, '0').slice(0, 6)}`;
      for (const entry of state) {
        const { atlas, pages } = entry;
        atlas.beginFrame();
        const style = atlas.styleFor('14px system-ui', color, 14, 2);
        for (const cluster of clusters) {
          const slot = atlas.slotFor(style, cluster, 8.4, 0);
          // The page's texture created on first use, outside the timing.
          if (slot !== null) (pages as unknown as { textureFor(page: number): unknown }).textureFor(slot.page);
        }
        await device.queue.onSubmittedWorkDone();
        const copiesBefore = (pages as { copies?: number }).copies ?? pages.uploads;
        const start = performance.now();
        pages.flush();
        const flushed = performance.now();
        await device.queue.onSubmittedWorkDone();
        const done = performance.now();
        if (rep >= 5) {
          entry.flush.push(flushed - start);
          entry.done.push(done - start);
          entry.copies += ((pages as { copies?: number }).copies ?? pages.uploads) - copiesBefore;
        }
      }
    }
    const row: Record<string, unknown> = {};
    for (const entry of state) {
      row[entry.variant.name] = {
        flushMs: round(median(entry.flush)),
        untilDoneMs: round(median(entry.done)),
        untilDoneUsPerGlyph: Math.round((median(entry.done) * 1000) / count),
        copiesPerFlush: entry.copies / REPS
      };
      entry.pages.dispose();
    }
    out[`${count} glyphs a flush`] = row;
  }
  device.destroy();
  return out;
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

async function main(): Promise<void> {
  const result: Record<string, unknown> = { crossOriginIsolated, userAgent: navigator.userAgent };
  try {
    const adapter = await navigator.gpu.requestAdapter();
    result.adapter = adapter?.info?.description || adapter?.info?.architecture || adapter?.info?.vendor;
    result.pixels = await pixels();
    result.cost = await cost();
    say('done');
  } catch (error) {
    result.error = String(error instanceof Error ? (error.stack ?? error.message) : error);
    say(`failed: ${result.error}`);
  }
  (window as unknown as { __glyphCopyProbe: unknown }).__glyphCopyProbe = result;
}

void main();
