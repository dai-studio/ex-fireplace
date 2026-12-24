// T-9 and NFR-3: runs the test build for two hours with sound on, hiding the tab for five minutes
// in each half hour, and checks memory, speed, sound and network traffic.
// Usage: node scripts/soak.mjs [minutes] [minute to hide at] [minutes hidden]
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const [minutes = 120, hideAt = 15, hideFor = 5] = process.argv.slice(2).map(Number);
const HALF_HOUR = 30;
/** Loading and warming up are over by then. */
const settled = Math.min(10, Math.floor(minutes / 3));
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const dist = resolve(import.meta.dirname, '..', process.env.DIST ?? 'dist-test');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer(({ url }, response) => {
  const { pathname } = new URL(url, 'http://localhost');
  try {
    const file = readFileSync(join(dist, normalize(pathname === '/' ? 'index.html' : pathname)));
    response.setHeader('Content-Type', types[extname(pathname) || '.html'] ?? 'text/plain');
    response.end(file);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

// Playwright keeps every page visible, so this talks to the browser directly.
const profile = mkdtempSync(join(tmpdir(), 'soak-'));
const browser = spawn(
  chromium.executablePath(),
  [
    '--headless=new',
    '--remote-debugging-port=0',
    '--mute-audio',
    '--no-first-run',
    `--user-data-dir=${profile}`,
    ...(process.env.CI ? ['--no-sandbox', '--enable-unsafe-swiftshader'] : []),
    'about:blank',
  ],
  { stdio: ['ignore', 'ignore', 'pipe'] },
);
const root = await new Promise((resolve, reject) => {
  let text = '';
  browser.stderr.on('data', (chunk) => {
    text += chunk;
    const port = text.match(/ws:\/\/127\.0\.0\.1:(\d+)/)?.[1];
    if (port) resolve(`http://127.0.0.1:${port}/json`);
  });
  browser.on('exit', () => reject(new Error(`The browser stopped: ${text}`)));
});
const openTab = async (url) =>
  (await fetch(`${root}/new?${encodeURIComponent(url)}`, { method: 'PUT' })).json();

async function connect({ webSocketDebuggerUrl }) {
  const socket = new WebSocket(webSocketDebuggerUrl);
  await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }));
  const waiting = new Map();
  const listeners = [];
  let last = 0;
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) waiting.get(message.id)?.(message);
    else for (const listener of listeners) listener(message);
  });
  const send = async (method, params = {}) => {
    const id = ++last;
    const { error, result } = await new Promise((resolve) => {
      waiting.set(id, resolve);
      socket.send(JSON.stringify({ id, method, params }));
    });
    waiting.delete(id);
    if (error) throw new Error(`${method}: ${error.message}`);
    return result;
  };
  const run = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description);
    return result.value;
  };
  return { send, run, listen: (listener) => listeners.push(listener) };
}

/** Runs in the page: listens to everything sent to the speakers, sample by sample. */
const meter = `
  const connect = AudioNode.prototype.connect;
  const code = \`registerProcessor('meter', class extends AudioWorkletProcessor {
    constructor() { super(); this.silent = 0; this.gap = 0; this.blocks = 0; this.crackles = 0;
      this.port.onmessage = () => { this.port.postMessage([this.blocks * 128 / sampleRate,
        this.gap * 128 / sampleRate, this.crackles]); this.blocks = this.gap = this.crackles = 0; }; }
    process([input]) { let peak = 0;
      for (const channel of input) for (const v of channel) peak = Math.max(peak, Math.abs(v));
      this.blocks++; this.silent = peak < 1e-5 ? this.silent + 1 : 0;
      this.gap = Math.max(this.gap, this.silent); if (peak > 0.015) this.crackles++;
      return true; } })\`;
  AudioNode.prototype.connect = function (target, ...rest) {
    if (target instanceof AudioDestinationNode) {
      const { context } = this;
      context.audioWorklet.addModule('data:text/javascript,' + encodeURIComponent(code)).then(() => {
        const node = new AudioWorkletNode(context, 'meter');
        connect.call(this, node); connect.call(node, target);
        window.readMeter = () => new Promise((resolve) => {
          node.port.onmessage = ({ data }) => resolve(data); node.port.postMessage(0); });
      });
    }
    return connect.call(this, target, ...rest);
  };`;

const problems = [];
const check = (ok, text) => {
  if (!ok) problems.push(text);
};
try {
  const target = await openTab('about:blank');
  const tab = await connect(target);
  let requests = 0;
  tab.listen(({ method, params }) => {
    if (method === 'Network.requestWillBeSent' && !params.request.url.startsWith('data:'))
      requests++;
    if (method === 'Runtime.exceptionThrown') problems.push(params.exceptionDetails.text);
  });
  await tab.send('Page.enable');
  await tab.send('Runtime.enable');
  await tab.send('Network.enable');
  await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: meter });
  await tab.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/?seed=1` });
  for (
    let i = 0;
    !(await tab.run(`!!document.querySelector('#fire.lit') && !!window.fireApp`));
    i++
  ) {
    if (i > 100) throw new Error('The fire did not start');
    await pause(300);
  }
  await tab.run(`window.intervals = []; window.lastDraw = 0;
    fireApp.onDraw((now) => { intervals.push(now - lastDraw); lastDraw = now; });
    document.querySelector('#sound').click()`);
  await pause(3000);
  await tab.run('readMeter()');
  requests = 0;

  /** One minute at a time. */
  const minute = async () => {
    await tab.run('intervals = []; readMeter()');
    const from = Date.now();
    await pause(60_000);
    const [heard, gap, crackles] = await tab.run('readMeter()');
    const seconds = (Date.now() - from) / 1000;
    const drawn = await tab.run(`({
      hidden: document.visibilityState === 'hidden', frames: intervals.length, tier: fireApp.tier,
      median: intervals.sort((a, b) => a - b)[intervals.length >> 1] ?? 0, ...fireApp.stats() })`);
    await tab.run('intervals = []');
    await tab.send('HeapProfiler.collectGarbage');
    const { usedSize } = await tab.send('Runtime.getHeapUsage');
    return { ...drawn, heap: usedSize / 1e6, missing: seconds - heard, gap, crackles };
  };

  let cover;
  let first;
  let final;
  for (let i = 1; i <= minutes; i++) {
    const place = (i - 1) % HALF_HOUR;
    const hide = place >= hideAt && place < hideAt + hideFor;
    if (hide && !cover) {
      cover = await openTab('about:blank');
      await pause(1000);
    } else if (!hide && cover) {
      await fetch(`${root}/close/${cover.id}`);
      await fetch(`${root}/activate/${target.id}`);
      cover = undefined;
      await pause(1000);
    }
    const now = await minute();
    console.log(
      `${i} min${now.hidden ? ' hidden' : ''}: heap ${now.heap.toFixed(2)} MB, ${now.frames} frames, median ${now.median.toFixed(1)} ms, ${now.geometries} geometries, ${now.textures} textures, quality ${now.tier}, longest silence ${now.gap.toFixed(3)} s, crackles ${now.crackles}, requests ${requests}`,
    );
    check(now.hidden === hide, `minute ${i}: the tab should be ${hide ? 'hidden' : 'visible'}`);
    if (hide) check(now.frames === 0, `minute ${i}: drew ${now.frames} frames while hidden`);
    check(now.gap < 0.05, `minute ${i}: ${now.gap.toFixed(2)} s of silence`);
    check(now.missing < 1, `minute ${i}: sound stopped for ${now.missing.toFixed(1)} s`);
    check(now.crackles >= 60, `minute ${i}: only ${now.crackles} crackles`);
    // A hidden tab draws nothing, so only visible minutes can be compared.
    if (!hide && (i <= settled || !first)) first = now;
    if (!hide) final = now;
  }
  const growth = final.heap - first.heap;
  const slower = final.median / first.median - 1;
  console.log(`Heap ${growth.toFixed(2)} MB, median frame ${(slower * 100).toFixed(1)}%`);
  check(growth <= 5, `the heap grew by ${growth.toFixed(1)} MB; the limit is 5 MB`);
  check(slower <= 0.1, `frames take ${(slower * 100).toFixed(0)}% longer; the limit is 10%`);
  check(final.geometries === first.geometries, 'the number of geometries changed');
  check(final.textures === first.textures, 'the number of textures changed');
  check(requests === 0, `${requests} network requests after loading`);
} catch (error) {
  problems.push(String(error));
}
browser.removeAllListeners('exit');
const stopped = new Promise((resolve) => browser.on('exit', resolve));
browser.kill();
await stopped;
server.close();
rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
console.log(problems.length ? `FAILED\n${problems.join('\n')}` : 'PASSED');
process.exit(problems.length ? 1 : 0);
