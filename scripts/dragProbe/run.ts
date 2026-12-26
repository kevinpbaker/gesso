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
// In a process of its own: this one has the server that the application asks.
const handOf = (from: object, to: object, rest: object) => new Promise<string>(done => {
  const code = `import { usePointer } from ${JSON.stringify(pathToFileURL(join(here, '../lib/desktopHands.ts')).href)}; console.log(usePointer(${JSON.stringify(from)}, ${JSON.stringify(to)}, ${JSON.stringify(rest)}));`;
  const hand = spawn(process.execPath, ['--input-type=module', '-e', code]); let out = '';
  hand.stdout.on('data', d => (out += d)); hand.stderr.on('data', d => (out += d)); hand.on('close', () => done(out.trim()));
});
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const said: any[] = [];
let waiting: ((n: string) => void) | null = null;
const folder = process.argv[3] === 'folder';
let png: Buffer = Buffer.alloc(0);
const html = readFileSync(join(here, 'page.html'), 'utf8');
createServer((q, r) => {
  let body = '';
  q.on('data', c => (body += c)).on('end', () => {
    r.setHeader('access-control-allow-origin', '*');
    if (q.url === '/say') { const o = JSON.parse(body); o.t = Date.now() % 1e6; said.push(o); r.end('{}'); }
    else if (q.url === '/order') { waiting?.(body); waiting = null; r.end('{}'); }
    else if (q.url === '/wait') { waiting = n => r.end(n); }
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
const box = join(dir, 'Dropped here'); mkdirSync(box);
if (folder) {
  if (win) execFileSync('powershell', ['-NoProfile', '-Command', `
    Start-Process explorer.exe '"${box}"'; Start-Sleep 5
    Add-Type -Namespace G -Name W -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr w, IntPtr a, int x, int y, int cx, int cy, uint f);'
    foreach ($w in (New-Object -ComObject Shell.Application).Windows()) { [void][G.W]::SetWindowPos([IntPtr]$w.HWND, [IntPtr](-1), ${T.x - 200}, ${T.y}, 700, 480, 0x40); "$($w.LocationURL)" }`], { stdio: 'inherit' });
  if (mac) execFileSync('osascript', ['-e', `tell application "Finder"
    activate
    set w to make new Finder window to (POSIX file "${box}" as alias)
    set current view of w to icon view
    set toolbar visible of w to false
    set bounds of w to {${T.x - 60}, ${T.y}, ${T.x + 380}, ${T.y + 380}}
    delay 1
    bounds of w
  end tell`], { stdio: 'inherit' });
  said.push({ target: 'ready' });
}
const target = folder ? spawn(process.execPath, ['-e', 'setInterval(() => {}, 1e6)']) : win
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
  for (const name of ['dragOutMac.ts', 'dragOutWindows.ts']) cpSync(join(here, '../../packages/electrobun/src', name), join(app, 'src', name));
  const wsrc = join(app, 'src/dragOutWindows.ts');
  let w = readFileSync(wsrc, 'utf8');
  w = w.replace("if ((user32.GetAsyncKeyState(1) & 0x8000) === 0) return { error: 'The button is up already.' };", "diag = { async: user32.GetAsyncKeyState(1), key: user32.GetKeyState(1), joined, here, there, fg: String(user32.GetForegroundWindow()), t0: Date.now() % 1e6 };")
    .replace("GetAsyncKeyState: {", "GetKeyState: { args: [i32], returns: i32 }, GetAsyncKeyState: {")
    .replace('function drag(', 'let diag;\nfunction drag(')
    .replace('self.postMessage(said)', 'self.postMessage({ ...said, diag: { ...diag, t1: Date.now() % 1e6 } })')
    .replace('on.onmessage = ({ data }) => {', 'on.onmessage = ({ data }) => { (globalThis as any).DIAG = { ...(data as any).diag, effect: data.effect };');
  writeFileSync(wsrc, w);
  const LOOP = `
const say = (o: unknown) => fetch('http://127.0.0.1:${PORT}/say', { method: 'POST', body: JSON.stringify(o) });
(async () => { for (;;) { try {
  const { n } = await fetch('http://127.0.0.1:${PORT}/wait').then(r => r.json()) as { n: number };
  const paths = files.slice(0, n); const from = performance.now();
  const came = process.platform === 'darwin' ? dragFilesOnMac({ paths }, ffi) : process.platform === 'win32' ? await dragFilesOnWindows(paths, window.ptr) : 'not here';
  await say({ page: 'native', came, diag: (globalThis as any).DIAG, ms: Math.round(performance.now() - from) });
} catch (e) { await say({ page: 'native', error: String(e), diag: (globalThis as any).DIAG }).catch(() => {}); await new Promise(r => setTimeout(r, 500)); } } })();`;
  writeFileSync(join(app, 'src/index.ts'), `import { BrowserWindow } from 'electrobun/main';\nimport * as ffi from 'bun:ffi';\nimport { dragFilesOnMac } from './dragOutMac';\nimport { dragFilesOnWindows, readyToDragOnWindows } from './dragOutWindows';\nif (process.platform === 'win32') readyToDragOnWindows();\nconst files = ${JSON.stringify([join(dir, 'one é.txt'), join(dir, 'two é.txt')])};\n${LOOP}\nconst window = new BrowserWindow({ title: 'probe', url: 'views://mainview/index.html${query}', frame: { x: 60, y: 60, width: 420, height: 580 } });\n`);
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
if (ready.moz) off = { x: ready.moz[0], y: ready.moz[1] };
console.log('offset', JSON.stringify(off));
if (!off) { console.log('NO MOVES reach the page'); process.exit(1); }
for (const [i, name] of (ready.names as string[]).entries()) {
  if (process.env.ONLY && !process.env.ONLY.split(',').includes(name)) continue;
  const mark = said.length;
  const top = 10 + i * 30;
  const hand = await handOf({ x: Math.round(off.x + 70), y: Math.round(off.y + top + 13) }, { x: T.x + (folder ? 160 : 100), y: T.y + (folder ? 240 : 100) }, { rest: Number(process.env.REST ?? 40), hold: 1000 });
  said.push({ page: 'hand is done', t: Date.now() % 1e6 });
  await until('', () => said.slice(mark).some(s => s.target || folder) && said.slice(mark).some(s => s.page === 'dragend'), 4000);
  await wait(folder ? 3000 : 300);
  if (folder) console.log('FOLDER', name, JSON.stringify(readdirSync(box)), mac ? JSON.stringify(readdirSync(join(homedir(), 'Desktop'))) : '');
  console.log(`\n=== ${host} ${process.platform} ${name} ${hand === 'done' ? '' : hand}`);
  for (const s of said.slice(mark)) if (s.page !== 'move') console.log('   ', JSON.stringify(s));
}
target.kill(); child.kill();
process.exit(0);
