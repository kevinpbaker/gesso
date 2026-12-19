/**
 * Records the README's hero GIF from the thread demo on Why Gesso.
 *
 * The GIF makes the README's first claim: one component runs twice, in
 * a render worker and on the main thread, and the main thread is
 * blocked for three seconds. It is recorded rather than drawn, so it is
 * evidence of the same kind as the figures, and it is recorded by a
 * script so the next person can make it again after the demo changes.
 *
 * Headless Chrome opens the page, the DevTools screencast collects
 * every frame the compositor produces with its timestamp, and a button
 * press blocks the main thread mid-recording. The screencast keeps
 * running through the block because a worker's `OffscreenCanvas`
 * reaches the compositor without the main thread, which is the point
 * being filmed. The frames are put on a steady 25 fps timeline,
 * cropped to the demo, and written as a GIF by ffmpeg, which has to be
 * on the PATH.
 *
 * After recording, look at the GIF and put the two longest-frame
 * readings it shows into the README's table, which quotes this run.
 *
 *   pnpm readme:gif                                        # from the live docs site
 *   pnpm readme:gif --url http://localhost:5174/guide/why-gesso
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { parseArgs } from 'node:util';
import { findChrome, openPage, waitFor } from './lib/devtools.ts';

const { values } = parseArgs({ options: { url: { type: 'string' } } });
const url = values.url ?? 'https://gesso-docs.vercel.app/guide/why-gesso';
const out = join(tmpdir(), 'gesso-readme-gif');
const gif = join(import.meta.dirname, '../brand/readme/worker-vs-main.gif');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'frames'), { recursive: true });

const { browser, devtools } = await openPage(findChrome(), {
  url,
  devtoolsPort: 9347,
  windowSize: [1200, 900],
  profileDir: join(out, 'profile')
});
const tools = devtools as unknown as { socket: WebSocket; send: typeof devtools.send };
try {
  await waitFor(
    'the demo',
    async () =>
      (await devtools.evaluate<boolean>(
        "document.querySelectorAll('.thread-demo-canvas canvas').length === 2 && !document.querySelector('.thread-demo-controls button').disabled"
      )) || undefined,
    30_000
  );
  await devtools.evaluate("document.querySelector('.thread-demo').scrollIntoView({ block: 'center' })");
  await new Promise(resolve => setTimeout(resolve, 1500));
  const rect = await devtools.evaluate<{ x: number; y: number; width: number; height: number }>(
    "(() => { const r = document.querySelector('.thread-demo').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()"
  );
  const frames: { t: number; file: string }[] = [];
  tools.socket.addEventListener('message', event => {
    const message = JSON.parse(String(event.data)) as {
      method?: string;
      params?: { data: string; sessionId: number; metadata: { timestamp: number } };
    };
    if (message.method !== 'Page.screencastFrame' || message.params === undefined) {
      return;
    }
    const file = join(out, 'frames', `${String(frames.length).padStart(5, '0')}.png`);
    writeFileSync(file, Buffer.from(message.params.data, 'base64'));
    frames.push({ t: message.params.metadata.timestamp, file });
    void devtools.send('Page.screencastFrameAck', { sessionId: message.params.sessionId });
  });
  await devtools.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  await new Promise(resolve => setTimeout(resolve, 1500));
  await devtools.evaluate("setTimeout(() => document.querySelector('.thread-demo-controls button').click(), 0)");
  await new Promise(resolve => setTimeout(resolve, 5500));
  await devtools.send('Page.stopScreencast');
  console.log(`${frames.length} frames over ${(frames.at(-1)!.t - frames[0]!.t).toFixed(1)} s`);
  // A constant 25 fps timeline: each tick shows the newest frame at or before it.
  const fps = 25;
  const start = frames[0]!.t;
  const end = frames.at(-1)!.t;
  const lines: string[] = [];
  let index = 0;
  for (let tick = start; tick <= end; tick += 1 / fps) {
    while (index + 1 < frames.length && frames[index + 1]!.t <= tick) {
      index++;
    }
    lines.push(`file '${frames[index]!.file}'`, `duration ${1 / fps}`);
  }
  writeFileSync(join(out, 'list.txt'), lines.join('\n') + '\n');
  const pad = 12;
  const crop = `crop=${Math.round(rect.width + pad * 2)}:${Math.round(rect.height + pad * 2)}:${Math.max(0, Math.round(rect.x - pad))}:${Math.max(0, Math.round(rect.y - pad))}`;
  const filter = `${crop},scale=720:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`;
  execFileSync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    join(out, 'list.txt'),
    '-vf',
    filter,
    '-loop',
    '0',
    gif
  ]);
  console.log(`Wrote ${gif}. Read its two longest frames into the README's table.`);
} finally {
  devtools.close();
  browser.kill();
}
