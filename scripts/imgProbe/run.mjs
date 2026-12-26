import { webkit } from '@playwright/test';
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const cases = {
  plainData: { src: 'data' },
  blob: { src: 'blob' },
  seeThrough: { src: 'blob', opacity: 0 },
  canvasPng: { src: 'canvas' },
  dragImage: { src: 'blob', ghost: true },
  capture: { src: 'blob', capture: true },
  noEvents: { src: 'blob', noEvents: true },
  setData: { src: 'blob', setData: true },
  all: { src: 'canvas', opacity: 0, ghost: true, capture: true, noEvents: true }
};
for (const [name, c] of Object.entries(cases)) {
  const browser = await webkit.launch();
  const page = await browser.newPage();
  await page.setContent('<body style="margin:0">');
  await page.evaluate(async ({ c, png }) => {
    window.log = [];
    let src = 'data:image/png;base64,' + png;
    if (c.src === 'blob') src = URL.createObjectURL(await (await fetch(src)).blob());
    if (c.src === 'canvas') { const k = document.createElement('canvas'); k.width = 480; k.height = 240; k.getContext('2d').fillRect(0, 0, 200, 200); src = URL.createObjectURL(await new Promise(r => k.toBlob(r))); }
    const i = document.createElement('img'); i.src = src; i.draggable = true;
    i.style.cssText = `position:fixed;left:20px;top:20px;width:200px;height:60px;opacity:${c.opacity ?? 1}`;
    document.body.append(i);
    const g = document.createElement('div'); g.textContent = 'ghost'; g.style.cssText = 'position:fixed;left:-10000px;top:0'; document.body.append(g);
    if (c.capture) i.addEventListener('pointerdown', e => i.setPointerCapture(e.pointerId));
    i.addEventListener('dragstart', e => {
      if (c.ghost) e.dataTransfer.setDragImage(g, -12, -12);
      if (c.setData) e.dataTransfer.setData('text/plain', 'x');
      if (c.noEvents) setTimeout(() => (i.style.pointerEvents = 'none'));
    });
    const b = document.createElement('div'); b.style.cssText = 'position:fixed;left:400px;top:0;width:200px;height:200px;background:#eee'; document.body.append(b);
    b.addEventListener('dragover', e => e.preventDefault());
    b.addEventListener('drop', e => { e.preventDefault(); log.push('drop ' + [...e.dataTransfer.types]); });
    for (const t of ['dragstart', 'dragend']) addEventListener(t, () => log.push(t));
  }, { c, png });
  const go = (async () => {
    await page.mouse.move(60, 50); await page.mouse.down(); await page.mouse.move(100, 50, { steps: 4 });
    await page.mouse.move(500, 100, { steps: 8 }); await page.mouse.up();
    return JSON.stringify(await page.evaluate(() => log));
  })();
  go.catch(() => {});
  console.log('CASE', name, await Promise.race([go.catch(e => e.message.slice(0, 200)), new Promise(r => setTimeout(() => r('HANGS'), 6000))]));
  await Promise.race([browser.close(), new Promise(r => setTimeout(r, 3000))]);
}
process.exit(0);
