import { spawn, execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { usePointer } from '../lib/desktopHands.ts';
const here = import.meta.dirname;
const host = process.argv[2]!;
const PORT = 47391;
const mac = process.platform === 'darwin', win = process.platform === 'win32';
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const said: any[] = [];
let png: Buffer = Buffer.alloc(0);
const html = readFileSync(join(here, 'page.html'), 'utf8');
createServer((q, r) => {
  let body = '';
  q.on('data', c => (body += c)).on('end', () => {
    r.setHeader('access-control-allow-origin', '*');
    if (q.url === '/say') { const o = JSON.parse(body); said.push(o); r.end('{}'); }
    else if (q.url!.endsWith('.png')) { r.setHeader('content-type', 'image/png'); r.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')); }
    else { r.setHeader('content-type', 'text/html'); r.end(html); }
  });
}).listen(PORT, '127.0.0.1');
const dir = mkdtempSync(join(tmpdir(), 'drag-'));
writeFileSync(join(dir, 'one é.txt'), 'one'); writeFileSync(join(dir, 'two é.txt'), 'two');
const query = `?file=${encodeURIComponent(pathToFileURL(join(dir, 'one é.txt')).href)}`;
// The target, on the right.
const T = { x: 640, y: 120, w: 260, h: 300 };
const at = [T.x, T.y, T.w, T.h].map(String);
const target = win
  ? spawn('powershell', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', join(here, 'target.ps1'), ...at])
  : mac
    ? spawn('swift', [join(here, 'target.swift'), ...at])
    : spawn('python3', [join(here, 'target.py'), ...at]);
target.stderr!.on('data', d => console.log('target!', String(d).trim()));
let rest = '';
target.stdout!.on('data', d => { rest += d; const ls = rest.split('\n'); rest = ls.pop()!; for (const l of ls) if (l.trim()) said.push({ target: JSON.parse(l) }); });
const until = async (what: string, f: () => any, ms: number) => { const end = Date.now() + ms; while (Date.now() < end) { const v = f(); if (v) return v; await wait(100); } console.log('TIMEOUT', what); return null; };
await until('target', () => said.find(s => s.target === 'ready'), 120_000);
const url = `http://127.0.0.1:${PORT}/${query}`;
const profile = mkdtempSync(join(tmpdir(), 'prof-'));
let child;
if (host === 'electrobun') {
  const app = join(mkdtempSync(join(tmpdir(), 'eb-')), 'app');
  mkdirSync(join(app, 'src'), { recursive: true }); mkdirSync(join(app, 'page'));
  const tpl = join(here, '../../packages/create-gesso-app/templates/electrobun');
  cpSync(join(tpl, 'hutch.config.ts'), join(app, 'hutch.config.ts'));
  writeFileSync(join(app, 'package.json'), '{"name":"probe","version":"0.0.1","type":"module"}');
  writeFileSync(join(app, 'page/index.html'), html);
  writeFileSync(join(app, 'electrobun.config.ts'), `export default { app: { name: 'probe', identifier: 'com.example.probe', version: '0.0.1' }, build: { mainProcess: 'bun', bun: { entrypoint: 'src/index.ts' }, copy: { 'page/index.html': 'views/mainview/index.html' }, mac: { bundleCEF: false }, linux: { bundleCEF: false }, win: { bundleCEF: false } } };`);
  writeFileSync(join(app, 'src/index.ts'), `import { BrowserWindow } from 'electrobun/main';\nnew BrowserWindow({ title: 'probe', url: 'views://mainview/index.html${query}', frame: { x: 60, y: 60, width: 420, height: 580 } });\n`);
  const bin = win ? 'hutch.exe' : 'hutch', root = join(homedir(), '.hutch/npm/electrobun');
  let hutch = '';
  for (const v of readdirSync(root)) for (const p of readdirSync(join(root, v))) if (existsSync(join(root, v, p, 'bin', bin))) hutch = join(root, v, p, 'bin', bin);
  execFileSync(hutch, ['electrobun', 'prepare'], { cwd: app, stdio: 'inherit' });
  child = spawn(hutch, ['electrobun', 'dev'], { cwd: app });
} else {
  const flags = [`--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--window-position=40,40', '--window-size=520,700', `--app=${url}`];
  const bins: Record<string, string> = win
    ? { chrome: 'C:/Program Files/Google/Chrome/Application/chrome.exe', edge: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', firefox: 'C:/Program Files/Mozilla Firefox/firefox.exe' }
    : mac
      ? { chrome: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', firefox: '/Applications/Firefox.app/Contents/MacOS/firefox' }
      : { chrome: 'google-chrome', firefox: 'firefox' };
  if (host === 'safari') child = spawn('open', ['-a', 'Safari', url]);
  else if (host === 'firefox') child = spawn(bins.firefox!, ['--profile', profile, '--no-remote', '--width', '520', '--height', '700', url]);
  else child = spawn(bins[host]!, flags);
}
child.stdout!.on('data', d => console.log('host:', String(d).trim().slice(0, 400)));
child.stderr!.on('data', d => console.log('host!', String(d).trim().slice(0, 400)));
child.on('error', e => console.log('host error', e.message));
const ready = await until('page', () => said.find(s => s.page === 'ready'), 180_000);
if (!ready) process.exit(1);
console.log(JSON.stringify(ready));
await wait(3000);
if (host === 'safari') execFileSync('osascript', ['-e', 'tell application "Safari" to set bounds of front window to {40, 40, 600, 740}', '-e', 'tell application "Safari" to activate']);
// Where the page is on the screen: a hand's point against the page's own.
let off: { x: number; y: number } | null = null;
for (const p of [{ x: 260, y: 400 }, { x: 250, y: 420 }, { x: 330, y: 300 }]) {
  usePointer(p, { x: p.x + 6, y: p.y + 6 });
  await wait(700);
  const m = said.filter(s => s.page === 'move').at(-1);
  if (m) { off = { x: p.x + 6 - m.x, y: p.y + 6 - m.y }; console.log('calibrated', JSON.stringify(m), JSON.stringify(off)); }
}
if (!off) { console.log('NO MOVES reach the page'); process.exit(1); }
for (const [i, name] of (ready.names as string[]).entries()) {
  const mark = said.length;
  const top = 10 + i * 30;
  const hand = usePointer({ x: Math.round(off.x + 70), y: Math.round(off.y + top + 13) }, { x: T.x + 100, y: T.y + 100 });
  await until('', () => said.slice(mark).some(s => s.target) && said.slice(mark).some(s => s.page === 'dragend'), 4000);
  await wait(300);
  console.log(`\n=== ${host} ${process.platform} ${name} ${hand === 'done' ? '' : hand}`);
  for (const s of said.slice(mark)) if (s.page !== 'move') console.log('   ', JSON.stringify(s));
}
target.kill(); child.kill();
process.exit(0);
