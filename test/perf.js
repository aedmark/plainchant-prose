/*
 * Deterministic performance benchmark and 120,000-word budget check for Plainchant Prose (P2-06).
 * Measures 60,000-, 120,000-, and 200,000-word fixtures over 7 warm runs each.
 */
const child = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { performance } = require('perf_hooks');

const Prose = require('../src/prose.js');
const BookChange = require('../src/book-change.js');
const { generatePerfBook } = require('./perf-fixtures.js');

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

// Reference-environment budgets for 120,000 words (~2.5x observed median, >=1.5x observed slowest).
const BUDGETS_120K = {
    parseBook: { median: 350, max: 500 },
    parseLongChapter: { median: 35, max: 50 },
    firstPreviewHtml: { median: 5, max: 10 },
    binderBuild: { median: 350, max: 500 },
    wholeBookSearch: { median: 15, max: 25 },
    sceneMove: { median: 450, max: 600 },
    browserFirstPreview: { median: 75, max: 120 },
    browserKeystrokeRedraw: { median: 30, max: 50 },
    browserSave: { median: 30, max: 60 },
    browserSceneMove: { median: 1300, max: 1800 }
};

function stats(samples) {
    const sorted = samples.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    return { median: median, max: sorted[sorted.length - 1], runs: samples };
}

function measure(fn, warmups = 2, runs = 7) {
    for (let i = 0; i < warmups; i++) fn();
    const samples = [];
    for (let i = 0; i < runs; i++) {
        const t0 = performance.now();
        fn();
        samples.push(performance.now() - t0);
    }
    return stats(samples);
}

function findChrome() {
    const named = process.env.CHROME;
    if (named) return fs.existsSync(named) ? { bin: named } : { reason: 'CHROME does not exist: ' + named };
    for (const name of ['google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser']) {
        const found = child.spawnSync('which', [name], { encoding: 'utf8' });
        if (found.status === 0 && found.stdout.trim()) return { bin: found.stdout.trim() };
    }
    return { reason: 'no Chrome or Chromium found on PATH or in CHROME' };
}

function startServer() {
    const server = http.createServer((req, res) => {
        const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
        const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
        const file = path.resolve(root, rel);
        if (file !== root && !file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
            res.writeHead(404).end('Not found');
            return;
        }
        const ext = path.extname(file);
        res.writeHead(200, {
            'Content-Type': mime[ext] || 'application/octet-stream',
            'Cache-Control': 'no-store',
            ...(ext === '.html' && csp ? { 'Content-Security-Policy': csp } : {})
        });
        fs.createReadStream(file).pipe(res);
    });
    return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function pipeClient(proc) {
    const input = proc.stdio[3];
    const output = proc.stdio[4];
    const pending = new Map();
    const listeners = new Map();
    let buffer = Buffer.alloc(0);
    let nextId = 1;
    output.on('data', (chunk) => {
        buffer = Buffer.concat([buffer, chunk]);
        for (;;) {
            const end = buffer.indexOf(0);
            if (end === -1) break;
            const msg = JSON.parse(buffer.subarray(0, end).toString('utf8'));
            buffer = buffer.subarray(end + 1);
            if (msg.id && pending.has(msg.id)) {
                const { resolve, reject } = pending.get(msg.id);
                pending.delete(msg.id);
                if (msg.error) reject(new Error(msg.error.message));
                else resolve(msg.result);
            } else if (msg.method && listeners.has(msg.method)) {
                listeners.get(msg.method)(msg.params, msg.sessionId);
            }
        }
    });
    return {
        send(method, params, sessionId) {
            const id = nextId++;
            return new Promise((resolve, reject) => {
                pending.set(id, { resolve, reject });
                input.write(JSON.stringify({ id, method, params: params || {}, ...(sessionId ? { sessionId } : {}) }) + '\0');
            });
        },
        waitFor(method, sessionId) {
            return new Promise((resolve) => {
                listeners.set(method, (params, sid) => {
                    if (!sessionId || sid === sessionId) {
                        listeners.delete(method);
                        resolve(params);
                    }
                });
            });
        }
    };
}

async function evaluate(cdp, sessionId, expression) {
    const res = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (res.exceptionDetails) {
        const desc = res.exceptionDetails.exception && res.exceptionDetails.exception.description;
        throw new Error(desc || res.exceptionDetails.text || 'Runtime.evaluate failed');
    }
    return res.result.value;
}

async function measureChromium120k(files120k) {
    const chrome = findChrome();
    if (!chrome.bin) throw new Error('Chromium unavailable: ' + chrome.reason);
    const versionOut = child.spawnSync(chrome.bin, ['--version'], { encoding: 'utf8' });
    const chromeVersion = (versionOut.stdout || '').trim();

    const server = await startServer();
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'plainchant-prose-perf-'));
    const proc = child.spawn(chrome.bin, [
        '--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run',
        '--no-default-browser-check', '--disable-extensions', '--disable-background-networking',
        '--remote-debugging-pipe', '--user-data-dir=' + profile, 'about:blank'
    ], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
    const cdp = pipeClient(proc);
    try {
        const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
        const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
        await cdp.send('Page.enable', {}, sessionId);
        await cdp.send('Runtime.enable', {}, sessionId);
        const loaded = cdp.waitFor('Page.loadEventFired', sessionId);
        await cdp.send('Page.navigate', { url: 'http://127.0.0.1:' + server.address().port + '/app.html' }, sessionId);
        await loaded;
        await evaluate(cdp, sessionId, `(async () => {
            for (let i = 0; i < 120 && (typeof bookLibraryConnection === 'undefined' || !bookLibraryConnection || bookLibraryBusy); i++) {
                await new Promise((r) => setTimeout(r, 25));
            }
            if (typeof bookLibraryConnection === 'undefined' || !bookLibraryConnection) {
                throw new Error('Book library did not initialize');
            }
            const filesMap = ${JSON.stringify(files120k)};
            const bookId = 'perf-book-120k';
            const now = Date.now();
            const records = Object.entries(filesMap).map(([p, text]) => ({
                bookId, path: p, text, role: p === 'book.txt' ? 'index' : 'chapter', kind: 'text', revision: 0, updatedAt: now
            }));
            await Store.createBook(bookLibraryConnection, {
                book: { id: bookId, title: 'Perf 120k', revision: 0, createdAt: now, updatedAt: now },
                files: records
            });
            bookLibrarySelect.add(new Option('Perf 120k', bookId), 0);
            bookLibrarySelect.value = bookId;
            await runBookLibraryAction('Loading perf book…', (db) => loadBookLibrarySelection(db, true));
            if (bookEditing) await runBookLibraryAction('Saving…', finishBookEditing);
            bookSourceSelect.value = '01-chapter.md';
            showBookSource();
            await runBookLibraryAction('Opening editor…', startBookEditing);
            if (!bookEditing) throw new Error('Could not open perf chapter editor: ' + bookLibraryStatus.textContent);
        })()`);

        const results = await evaluate(cdp, sessionId, `(async () => {
            const bench = (fn, warmups, runs) => {
                for (let i = 0; i < warmups; i++) fn();
                const out = [];
                for (let i = 0; i < runs; i++) {
                    const t0 = performance.now();
                    fn();
                    out.push(performance.now() - t0);
                }
                return out;
            };
            const benchAsync = async (fn, warmups, runs) => {
                for (let i = 0; i < warmups; i++) await fn(i);
                const out = [];
                for (let i = 0; i < runs; i++) {
                    const t0 = performance.now();
                    await fn(i);
                    out.push(performance.now() - t0);
                }
                return out;
            };

            const firstPreviewSamples = bench(() => {
                renderedBookPreview = null;
                bookPreviewEnabled = true;
                bookReadingPreview.hidden = false;
                renderBookPreview();
            }, 2, 7);

            const file = bookSourceFiles.get('01-chapter.md');
            const origText = file.text;
            let toggle = false;
            const keystrokeRedrawSamples = bench(() => {
                toggle = !toggle;
                const edited = origText + (toggle ? 'a' : 'b');
                file.text = edited;
                renderBookPreview();
            }, 2, 7);
            file.text = origText;
            renderBookPreview();

            const saveSamples = await benchAsync(async (i) => {
                bookEditing.session.putText('01-chapter.md', 'chapter', origText + '\\n<!-- ' + i + ' -->');
                await bookEditing.session.save();
            }, 2, 7);
            bookEditing.session.putText('01-chapter.md', 'chapter', origText);
            await bookEditing.session.save();

            const sceneMoveSamples = await benchAsync(async () => {
                const plan = BookChange.planSceneStep(bookBinderFileMap(), '01-chapter.md', 0, 'down');
                await commitBookBinderPlan(plan, true, plan.label);
                await undoBookBinderMove(false);
            }, 1, 7);

            return {
                browserFirstPreview: firstPreviewSamples,
                browserKeystrokeRedraw: keystrokeRedrawSamples,
                browserSave: saveSamples,
                browserSceneMove: sceneMoveSamples
            };
        })()`);

        await cdp.send('Target.closeTarget', { targetId });
        return {
            chromeVersion,
            metrics: {
                browserFirstPreview: stats(results.browserFirstPreview),
                browserKeystrokeRedraw: stats(results.browserKeystrokeRedraw),
                browserSave: stats(results.browserSave),
                browserSceneMove: stats(results.browserSceneMove)
            }
        };
    } finally {
        if (proc.exitCode === null) {
            const exited = new Promise((resolve) => proc.once('exit', resolve));
            try { await cdp.send('Browser.close'); } catch (e) { proc.kill('SIGTERM'); }
            await exited;
        }
        await new Promise((resolve) => server.close(resolve));
        fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
}

async function main() {
    const cpus = os.cpus();
    const env = {
        os: os.platform() + ' ' + os.release() + ' (' + os.arch() + ')',
        cpu: cpus[0] ? cpus[0].model + ' (' + cpus.length + ' cores)' : 'unknown',
        node: process.version
    };

    const nodeReport = {};
    for (const words of [60000, 120000, 200000]) {
        const files = generatePerfBook(words);
        const longPath = '01-chapter.md';
        const longText = files[longPath];
        const parsedLong = Prose.parseChapter(longText, longPath);
        nodeReport[words] = {
            parseBook: measure(() => Prose.parseBook(files)),
            parseLongChapter: measure(() => Prose.parseChapter(longText, longPath)),
            firstPreviewHtml: measure(() => Prose.toHTML(parsedLong)),
            binderBuild: measure(() => BookChange.binder(files)),
            wholeBookSearch: measure(() => BookChange.findInBook(files, 'harbour', { caseSensitive: false })),
            sceneMove: measure(() => {
                const plan = BookChange.planSceneStep(files, longPath, 0, 'down');
                BookChange.apply(files, plan);
            })
        };
    }

    const browserResult = await measureChromium120k(generatePerfBook(120000));
    env.chromium = browserResult.chromeVersion;

    console.log('Reference environment:', JSON.stringify(env));
    for (const words of [60000, 120000, 200000]) {
        console.log('\nNode fixture ' + words + ' words (ms, 7 warm runs):');
        for (const [k, v] of Object.entries(nodeReport[words])) {
            console.log('  ' + k.padEnd(20) + ' median=' + v.median.toFixed(2) + '  slowest=' + v.max.toFixed(2));
        }
    }
    console.log('\nChromium 120,000 words (ms, 7 warm runs):');
    for (const [k, v] of Object.entries(browserResult.metrics)) {
        console.log('  ' + k.padEnd(24) + ' median=' + v.median.toFixed(2) + '  slowest=' + v.max.toFixed(2));
    }

    const combined120k = Object.assign({}, nodeReport[120000], browserResult.metrics);
    const failures = [];
    for (const [metric, limit] of Object.entries(BUDGETS_120K)) {
        const observed = combined120k[metric];
        if (!observed) failures.push(metric + ': missing');
        else if (observed.median > limit.median) {
            failures.push(metric + ' median ' + observed.median.toFixed(2) + 'ms > budget ' + limit.median + 'ms');
        } else if (observed.max > limit.max) {
            failures.push(metric + ' slowest ' + observed.max.toFixed(2) + 'ms > budget ' + limit.max + 'ms');
        }
    }
    if (failures.length) {
        console.error('\nFAIL 120,000-word budget(s):\n  ' + failures.join('\n  '));
        process.exitCode = 1;
    } else if (Object.keys(BUDGETS_120K).length) {
        console.log('\n120,000-word budgets: all ' + Object.keys(BUDGETS_120K).length + ' metrics within budget');
    }
}

main().catch((err) => {
    console.error('FAIL perf:', err);
    process.exitCode = 1;
});
