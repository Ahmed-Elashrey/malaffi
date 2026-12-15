/* The harness behind the suite: a local server for the page, one headless Chrome, and
   the few verbs every test needs. No dependencies: Node's own fetch and WebSocket talk
   to the browser, so a clean checkout on this box runs the whole thing with one command. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function startServer(root, port) {
  const srv = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}/index.html`); if (r.ok) return srv; } catch (e) { /* not up yet */ }
    await sleep(100);
  }
  srv.kill();
  throw new Error('the local server did not come up on port ' + port);
}

export async function startChrome(port, profile) {
  const chrome = spawn('google-chrome', [
    '--headless=new',
    '--remote-debugging-port=' + port,
    '--user-data-dir=' + profile,
    '--no-sandbox',
    '--window-size=390,844',
    '--disable-features=IsolateOrigins',
    'about:blank'
  ], { stdio: 'ignore' });
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (r.ok) return chrome;
    } catch (e) { /* not up yet */ }
    await sleep(100);
  }
  chrome.kill();
  throw new Error('the browser did not come up on port ' + port);
}

export async function connect(cdpPort) {
  const list = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
  const page = list.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const exceptions = [];
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m.result); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      exceptions.push(String((d.exception && d.exception.description) || d.text || '').slice(0, 200));
    }
  };
  await new Promise(r => { ws.onopen = r; });
  const send = (method, params = {}) => new Promise(res => {
    const i = ++id;
    pending.set(i, res);
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('DOM.enable');

  /* storage seeded before the page's own first line runs: nothing on the page can act
     before the test has said what state it is in, so a test never races a first-run
     overlay or a saved choice */
  const scripts = [];
  const addInitScript = async source => {
    const r = await send('Page.addScriptToEvaluateOnNewDocument', { source });
    if (r && r.identifier) scripts.push(r.identifier);
  };
  const clearInitScripts = async () => {
    for (const id of scripts.splice(0)) {
      try { await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: id }); } catch (e) { /* gone */ }
    }
  };

  const evaluate = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      throw new Error('page error: ' + String((d.exception && d.exception.description) || d.text || '').slice(0, 300));
    }
    return r.result.value;
  };
  const setFiles = async (selector, files) => {
    const doc = await send('DOM.getDocument', { depth: -1 });
    const q = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector });
    if (!q || !q.nodeId) throw new Error('no file input matches ' + selector);
    await send('DOM.setFileInputFiles', { files, nodeId: q.nodeId });
  };
  const viewport = (width, height, mobile = true) =>
    send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  const shot = async (file) => {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(file, Buffer.from(data, 'base64'));
  };
  const waitFor = async (expr, ms = 20000, step = 200) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      let v = false;
      try { v = await evaluate(expr); } catch (e) { v = false; }
      if (v) return true;
      await sleep(step);
    }
    return false;
  };
  return { send, evaluate, setFiles, viewport, shot, waitFor, exceptions, addInitScript, clearInitScripts, close: () => ws.close() };
}

/* the newest file that landed in the download folder, or null */
export function newestDownload(dir) {
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir).filter(f => !f.endsWith('.crdownload'));
  if (!files.length) return null;
  const full = files.map(f => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t)[0].f;
  const p = path.join(dir, full);
  return { name: full, path: p, size: fs.statSync(p).size };
}

export function fileKind(p) {
  const b = fs.readFileSync(p).subarray(0, 8);
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return 'pdf';   /* %PDF */
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b[0] === 0x50 && b[1] === 0x4b) return 'zip';
  return 'other';
}

export function emptyDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

export function tmpProfile(tag) {
  return path.join(os.tmpdir(), 'malaffi-tests-' + tag + '-' + Date.now());
}
