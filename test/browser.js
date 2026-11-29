/*
 * Maintained Chromium smoke for P0-06 & P5-08. Uses only Node platform APIs, an installed Chrome or Chromium, a
 * temporary profile, and the exact CSP from the Tauri configuration. The test-only probe is served as a same-origin
 * script so it runs under the production policy without changing app.html.
 */
const child = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..');
const config = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri', 'tauri.conf.json'), 'utf8'));
const csp = config.app && config.app.security && config.app.security.csp;
const mime = {
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
    '.woff2': 'font/woff2'
};

function findChrome() {
    const named = process.env.CHROME;
    if (named) return fs.existsSync(named) ? { bin: named } : { reason: 'CHROME does not exist: ' + named };
    for (const name of ['google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser']) {
        const found = child.spawnSync('which', [name], { encoding: 'utf8' });
        if (found.status === 0 && found.stdout.trim()) return { bin: found.stdout.trim() };
    }
    return { reason: 'no Chrome or Chromium found on PATH or in CHROME' };
}

const probe = [
    "'use strict';",
    'window.__proseBrowserProblems = [];',
    'window.addEventListener("error", function (e) { window.__proseBrowserProblems.push("error: " + (e.message || e.type)); });',
    'window.addEventListener("unhandledrejection", function (e) { window.__proseBrowserProblems.push("rejection: " + String(e.reason)); });',
    'window.addEventListener("securitypolicyviolation", function (e) { window.__proseBrowserProblems.push("csp: " + e.violatedDirective); });',
    'window.__runProseBrowserSmoke = async function () {',
    '  await whenReady();',
    '  var editorEl = document.getElementById("bookChapterEditor");',
    '  var editBtn = document.getElementById("bookEditBtn");',
    '  var previewBtn = document.getElementById("bookPreviewBtn");',
    '  var previewEl = document.getElementById("bookReadingPreview");',
    '  if (!editBtn || editBtn.hidden) throw new Error("Books starter chapter edit button missing");',
    '  editBtn.click();',
    '  for (var i = 0; i < 60 && editorEl.readOnly; i++) await new Promise(function (r) { setTimeout(r, 25); });',
    '  if (editorEl.readOnly) throw new Error("Chapter editor stayed read-only");',
    '  var raw = editorEl.value;',
    '  var start = raw.indexOf("tide");',
    '  editorEl.setSelectionRange(start, start + 4);',
    '  editorEl.dispatchEvent(new KeyboardEvent("keydown", { key: "b", ctrlKey: true, bubbles: true, cancelable: true }));',
    '  var bolded = raw.slice(0, start) + "**tide**" + raw.slice(start + 4);',
    '  if (editorEl.value !== bolded) throw new Error("Bold shortcut did not splice selection");',
    '  editorEl.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true }));',
    '  if (editorEl.value !== raw) throw new Error("Undo did not restore exact chapter source");',
    '  editorEl.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));',
    '  if (editorEl.value !== bolded) throw new Error("Redo did not restore bold");',
    '  previewBtn.click();',
    '  await new Promise(function (r) { requestAnimationFrame(r); });',
    '  if (previewEl.hidden || !previewEl.innerHTML.includes("<strong>tide</strong>")) throw new Error("Reading preview did not render bold");',
    '  return { title: document.title, booksActive: document.body.dataset.workspace === "books", problems: window.__proseBrowserProblems };',
    '};'
].join('\n');

function serveFile(req, res) {
    const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    if (pathname === '/__prose_browser_probe.js') {
        res.writeHead(200, { 'Content-Type': mime['.js'], 'Content-Security-Policy': csp });
        res.end(probe);
        return;
    }
    const rel = pathname.replace(/^\/+/, '') || 'index.html';
    const file = path.resolve(root, rel);
    if (file !== root && !file.startsWith(root + path.sep)) {
        res.writeHead(403);
        res.end();
        return;
    }
    fs.readFile(file, (error, bytes) => {
        if (error) {
            res.writeHead(404);
            res.end();
            return;
        }
        let body = bytes;
        if (rel === 'app.html') {
            body = Buffer.from(bytes.toString('utf8').replace('<head>', '<head>\n<script src="/__prose_browser_probe.js"></script>'));
        }
        res.writeHead(200, {
            'Content-Type': mime[path.extname(file)] || 'application/octet-stream',
            'Content-Security-Policy': csp,
            'Cache-Control': 'no-store'
        });
        res.end(body);
    });
}

async function main() {
    const chrome = findChrome();
    if (!chrome.bin) {
        console.log('  skip browser: not run (' + chrome.reason + ')');
        return;
    }
    const server = http.createServer(serveFile);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'prose-browser-'));
    const proc = child.spawn(chrome.bin, [
        '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-extensions',
        '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'
    ], { stdio: ['ignore', 'pipe', 'pipe'] });
    try {
        const wsUrl = await new Promise((resolve, reject) => {
            const t = setTimeout(() => reject(new Error('Chrome WebSocket startup timed out')), 15000);
            proc.stderr.on('data', (chunk) => {
                const m = String(chunk).match(/ws:\/\/[^\s]+/);
                if (m) { clearTimeout(t); resolve(m[0]); }
            });
            proc.once('exit', (code) => { clearTimeout(t); reject(new Error('Chrome exited ' + code)); });
        });
        const ws = new WebSocket(wsUrl);
        await new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', reject); });
        let seq = 0;
        const pending = new Map();
        const listeners = new Map();
        ws.addEventListener('message', (e) => {
            const msg = JSON.parse(e.data);
            if (msg.id && pending.has(msg.id)) {
                const p = pending.get(msg.id);
                pending.delete(msg.id);
                if (msg.error) p.reject(new Error(msg.error.message));
                else p.resolve(msg.result);
            } else if (msg.method && listeners.has(msg.method)) {
                for (const fn of listeners.get(msg.method)) fn(msg);
            }
        });
        const send = (method, params, sessionId) => new Promise((resolve, reject) => {
            const id = ++seq;
            pending.set(id, { resolve, reject });
            ws.send(JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params }));
        });
        const targetId = (await send('Target.createTarget', { url: 'about:blank' })).targetId;
        const sessionId = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
        await send('Page.enable', {}, sessionId);
        const loaded = new Promise((resolve) => listeners.set('Page.loadEventFired', [resolve]));
        await send('Page.navigate', { url: 'http://127.0.0.1:' + port + '/app.html' }, sessionId);
        await loaded;
        const res = await send('Runtime.evaluate', {
            expression: 'window.__runProseBrowserSmoke()',
            awaitPromise: true,
            returnByValue: true
        }, sessionId);
        if (res.exceptionDetails) throw new Error(JSON.stringify(res.exceptionDetails));
        const state = res.result && res.result.value;
        if (!state || !state.booksActive) throw new Error('Books workspace is not active');
        if (state.problems.length) throw new Error('Browser problems: ' + state.problems.join('; '));
        try { await send('Browser.close'); } catch (e) { proc.kill('SIGTERM'); }
        await new Promise((resolve) => proc.once('exit', resolve));
        const version = child.execFileSync(chrome.bin, ['--version'], { encoding: 'utf8' }).trim();
        console.log('  ok   browser: Books workspace, Markdown emphasis with undo and redo under the exact CSP (' + version + ')');
        console.log('\n1/1 passed');
    } finally {
        if (proc.exitCode === null) proc.kill('SIGKILL');
        server.close();
        fs.rmSync(profile, { recursive: true, force: true });
    }
}

main().catch((error) => {
    console.error('  FAIL browser:', error.message);
    process.exit(1);
});
