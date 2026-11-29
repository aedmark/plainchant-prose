/*
 * P5-05 release-fixture verification matrix (D-013, D-056).
 * Exercises canonical novel and non-fiction fixtures across pure exports, EPUBCheck, DAISY Ace,
 * Plainchant Scribe (read-only), LibreOffice, Calibre, Chromium, and the Linux .deb package.
 */
'use strict';

const assert = require('assert/strict');
const child = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..');
const SCRIBE_REPO = process.env.SCRIBE_REPO || path.resolve(ROOT, '..', 'plainchant-scribe');

function loadDomainModules() {
    globalThis.Prose = require('../src/prose.js');
    globalThis.ProseXhtml = require('../src/prose-xhtml.js');
    globalThis.XmlAst = require('../src/xml-ast.js');
    globalThis.BookTemplate = require('../src/book-template.js');
    globalThis.BookExport = require('../src/book-export.js');
    globalThis.Zip = require('../src/zip.js');
    globalThis.Epub = require('../src/epub.js');
    globalThis.Docx = require('../src/docx.js');
    globalThis.BookIndex = require('../src/book-index.js');
    globalThis.Stats = require('../src/stats.js');
    globalThis.BookArchive = require('../src/book-archive.js');
    globalThis.EpubHandoff = require('../src/epub-handoff.js');
    globalThis.MarkdownExport = require('../src/markdown-export.js');
    globalThis.DocxExport = require('../src/docx-export.js');
    return require('./handoff-fixtures.js');
}

function execLine(bin, args, opts) {
    const res = child.spawnSync(bin, args, Object.assign({ encoding: 'utf8' }, opts || {}));
    const text = ((res.stdout || '') + (res.stderr || '')).trim();
    return text || null;
}

function whichAny(names) {
    for (const name of names) {
        const found = execLine('which', [name]);
        if (found) return found.split(/\r?\n/)[0].trim();
    }
    return null;
}

function findEpubcheckJar() {
    if (process.env.EPUBCHECK_JAR && fs.existsSync(process.env.EPUBCHECK_JAR)) return process.env.EPUBCHECK_JAR;
    const localCandidate = path.join(ROOT, '.tools', 'epubcheck-5.4.0', 'epubcheck.jar');
    if (fs.existsSync(localCandidate)) return localCandidate;
    const siblingCandidate = path.join(SCRIBE_REPO, '.tools', 'epubcheck-5.4.0', 'epubcheck.jar');
    if (fs.existsSync(siblingCandidate)) return siblingCandidate;
    return null;
}

function findAceCli() {
    if (process.env.ACE_CLI && fs.existsSync(process.env.ACE_CLI)) return process.env.ACE_CLI;
    const localCandidate = path.join(ROOT, '.tools', 'ace', 'node_modules', '.bin', 'ace-cli');
    if (fs.existsSync(localCandidate)) return localCandidate;
    const siblingCandidate = path.join(SCRIBE_REPO, '.tools', 'ace', 'node_modules', '.bin', 'ace-cli');
    if (fs.existsSync(siblingCandidate)) return siblingCandidate;
    return null;
}

function runEpubcheck(jar, epubPath, reportPath) {
    try {
        child.execFileSync('java', ['-jar', jar, epubPath, '--json', reportPath], { stdio: 'ignore' });
    } catch (err) {
        // EPUBCheck returns non-zero when validation issues exist.
    }
    return JSON.parse(fs.readFileSync(reportPath, 'utf8'));
}

function pngDimensions(buf) {
    const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    if (buf.length < 24 || !buf.subarray(0, 8).equals(sig)) return null;
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function collectAceViolations(report) {
    const out = [];
    for (const assertion of (report.assertions || [])) {
        const doc = assertion['earl:testSubject'] && assertion['earl:testSubject'].url;
        for (const sub of (assertion.assertions || [])) {
            const test = sub['earl:test'] || {};
            const res = sub['earl:result'] || {};
            out.push({
                doc: doc || '',
                impact: test['earl:impact'] || '',
                title: test['dct:title'] || '',
                desc: res['dct:description'] || ''
            });
        }
    }
    return out;
}

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.txt': 'text/plain; charset=utf-8'
};

function startStaticServer() {
    return new Promise((resolve) => {
        const server = http.createServer((req, res) => {
            const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
            const rel = urlPath === '/' ? 'app.html' : urlPath.replace(/^\/+/, '');
            const full = path.resolve(ROOT, rel);
            if (!full.startsWith(ROOT + path.sep) && full !== ROOT) {
                res.writeHead(403);
                res.end();
                return;
            }
            if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) {
                res.writeHead(404);
                res.end();
                return;
            }
            const ext = path.extname(full);
            res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
            fs.createReadStream(full).pipe(res);
        });
        server.listen(0, '127.0.0.1', () => resolve(server));
    });
}

async function verifyChromium(chromeBin, fixtures) {
    const server = await startStaticServer();
    const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prose-release-chrome-'));
    const port = server.address().port;
    const origin = 'http://127.0.0.1:' + port;
    const proc = child.spawn(chromeBin, [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        '--disable-extensions',
        '--remote-debugging-port=0',
        '--user-data-dir=' + profileDir,
        'about:blank'
    ], { stdio: ['ignore', 'pipe', 'pipe'] });

    let wsUrl = '';
    try {
        await new Promise((resolve, reject) => {
            const timeout = setTimeout(() => reject(new Error('Chrome WebSocket startup timed out')), 15000);
            proc.stderr.on('data', (chunk) => {
                const match = String(chunk).match(/ws:\/\/[^\s]+/);
                if (match && !wsUrl) {
                    wsUrl = match[0];
                    clearTimeout(timeout);
                    resolve();
                }
            });
            proc.once('exit', (code) => {
                clearTimeout(timeout);
                reject(new Error('Chrome exited before DevTools socket: ' + code));
            });
        });

        const ws = new WebSocket(wsUrl);
        await new Promise((resolve, reject) => {
            ws.addEventListener('open', resolve);
            ws.addEventListener('error', reject);
        });
        let seq = 0;
        const pending = new Map();
        const listeners = new Map();
        ws.addEventListener('message', (event) => {
            const msg = JSON.parse(event.data);
            if (msg.id && pending.has(msg.id)) {
                const { resolve, reject } = pending.get(msg.id);
                pending.delete(msg.id);
                if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
                else resolve(msg.result);
            } else if (msg.method && listeners.has(msg.method)) {
                for (const fn of listeners.get(msg.method)) fn(msg);
            }
        });
        const send = (method, params, sessionId) => new Promise((resolve, reject) => {
            const id = ++seq;
            pending.set(id, { resolve, reject });
            ws.send(JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params }));
        });
        const on = (method, fn) => {
            if (!listeners.has(method)) listeners.set(method, []);
            listeners.get(method).push(fn);
        };

        const externalHosts = [];
        const exceptions = [];
        on('Network.requestWillBeSent', (msg) => {
            const url = msg.params && msg.params.request && msg.params.request.url;
            if (!url) return;
            if (url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('about:')) return;
            if (!url.startsWith(origin + '/') && url !== origin) externalHosts.push(url);
        });
        on('Runtime.exceptionThrown', (msg) => {
            const det = msg.params && msg.params.exceptionDetails;
            const url = (det && det.url) || '';
            if (url === 'about:srcdoc') return;
            const desc = (det && det.exception && det.exception.description) || (det && det.text) || JSON.stringify(msg.params);
            exceptions.push(desc);
        });

        const targetId = (await send('Target.createTarget', { url: 'about:blank' })).targetId;
        const sessionId = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
        await send('Page.enable', {}, sessionId);
        await send('Network.enable', {}, sessionId);
        await send('Runtime.enable', {}, sessionId);
        const loaded = new Promise((resolve) => {
            on('Page.loadEventFired', resolve);
        });
        await send('Page.navigate', { url: origin + '/app.html' }, sessionId);
        await loaded;

        const waitReady = `(async () => {
            for (let i = 0; i < 100; i++) {
                if (document.readyState === 'complete' && typeof whenReady === 'function') {
                    await whenReady();
                    return true;
                }
                await new Promise((r) => setTimeout(r, 50));
            }
            throw new Error('app.html did not become ready');
        })()`;
        await send('Runtime.evaluate', { expression: waitReady, awaitPromise: true, returnByValue: true }, sessionId);

        for (const fx of fixtures) {
            const payload = JSON.stringify({ name: fx.name, files: fx.files, expectedChapterTitle: fx.expectedChapterTitle, expectedTitle: fx.expectedTitle });
            const res = await send('Runtime.evaluate', {
                expression: `(async () => {
                    const fx = ${payload};
                    const archiveEntries = Object.keys(fx.files).map((p) => ({ path: p, kind: 'text', text: fx.files[p] }));
                    const bytes = await BookArchive.build(archiveEntries);
                    const file = new File([bytes], fx.name + '.zip', { type: 'application/zip' });
                    const dt = new DataTransfer();
                    dt.items.add(file);
                    const input = document.getElementById('bookImportInput');
                    input.files = dt.files;
                    input.dispatchEvent(new Event('change', { bubbles: true }));

                    for (let i = 0; i < 120; i++) {
                        if (typeof bookLibrarySelect !== 'undefined' && bookLibrarySelect.value &&
                            typeof bookSourceFiles !== 'undefined' &&
                            bookSourceFiles.get('book.txt') && bookSourceFiles.get('book.txt').text === fx.files['book.txt']) {
                            break;
                        }
                        await new Promise((r) => setTimeout(r, 50));
                    }
                    if (!bookSourceFiles.get('book.txt') || bookSourceFiles.get('book.txt').text !== fx.files['book.txt']) {
                        throw new Error('ZIP import did not open ' + fx.name);
                    }

                    const firstChapter = Object.keys(fx.files).find((k) => k.endsWith('.md'));
                    if (bookSourceSelect.value !== firstChapter) {
                        bookSourceSelect.value = firstChapter;
                        bookSourceSelect.dispatchEvent(new Event('change'));
                    }
                    if (bookReadingPreview.hidden) bookPreviewBtn.click();
                    await new Promise(requestAnimationFrame);
                    const previewHtml = bookPreviewContent.innerHTML;
                    if (!previewHtml.includes(fx.expectedChapterTitle)) {
                        throw new Error('Preview missing chapter heading for ' + fx.name);
                    }
                    if (/\\[\\[|\\/= Mara|Boneyard|Secret synopsis/i.test(previewHtml)) {
                        throw new Error('Preview leaked private marks for ' + fx.name);
                    }

                    const map = {};
                    bookSourceFiles.forEach((entry, key) => { map[key] = entry.text; });
                    const epub = await EpubHandoff.build(map, { uuid: '33333333-3333-4333-8333-333333333333', now: '2026-11-29T12:00:00Z' });
                    const md = MarkdownExport.build(map, {});
                    const docx = DocxExport.build(map);
                    if (!epub.ok || !md.ok || !docx.ok) {
                        throw new Error('In-browser export failed for ' + fx.name);
                    }

                    const activeId = bookLibrarySelect.value;
                    const opened = await Store.openBooks(indexedDB);
                    const stored = await Store.loadBook(opened.db, activeId);
                    opened.db.close();
                    for (const [k, v] of Object.entries(fx.files)) {
                        const found = stored.files.find((f) => f.path === k);
                        if (!found || found.text !== v) {
                            throw new Error('IndexedDB bytes altered for ' + fx.name + ' / ' + k);
                        }
                    }
                    return {
                        bookId: activeId,
                        epubBytes: epub.bytes ? epub.bytes.length : -1,
                        docxBytes: docx.bytes ? docx.bytes.length : -1,
                        mdChars: md.markdown ? md.markdown.length : -1
                    };
                })()`,
                awaitPromise: true,
                returnByValue: true
            }, sessionId);
            if (res.exceptionDetails) {
                throw new Error('Chromium evaluation failed for ' + fx.name + ': ' + JSON.stringify(res.exceptionDetails));
            }
            const val = res.result && res.result.value;
            if (!val) throw new Error('Chromium evaluation returned no value for ' + fx.name + ': ' + JSON.stringify(res));
            console.log('  ok   chromium (' + fx.name + '): imported ZIP, rendered preview without private leaks, built EPUB (' + val.epubBytes + ' B) / DOCX (' + val.docxBytes + ' B) / MD (' + val.mdChars + ' chars), preserved exact IndexedDB bytes');
        }

        assert.deepEqual(externalHosts, [], 'Unexpected external host requests: ' + externalHosts.join(', '));
        assert.deepEqual(exceptions, [], 'Unhandled page exceptions: ' + exceptions.join('; '));
        console.log('  ok   chromium: zero external host requests and zero page exceptions');

        try { await send('Browser.close'); } catch (e) { proc.kill('SIGTERM'); }
        await new Promise((resolve) => proc.once('exit', resolve));
    } finally {
        if (proc.exitCode === null) proc.kill('SIGKILL');
        await new Promise((resolve) => server.close(resolve));
        fs.rmSync(profileDir, { recursive: true, force: true });
    }
}

async function main() {
    const { novelFixture, nonfictionFixture } = loadDomainModules();
    const fixtures = [
        {
            name: 'novel',
            files: novelFixture(),
            expectedTitle: 'The Salt Road',
            expectedAuthor: 'A. Writer',
            expectedLang: 'eng',
            expectedChapterTitle: 'The Harbour',
            expectedWords: ['silver', 'stone', 'Low water was recorded at dawn.']
        },
        {
            name: 'nonfiction',
            files: nonfictionFixture(),
            expectedTitle: 'Tidal Signals',
            expectedAuthor: 'B. Researcher',
            expectedLang: 'eng',
            expectedPublisher: 'North Star Press',
            expectedChapterTitle: 'Survey Methods',
            expectedWords: ['brass', 'Admiralty Tide Tables']
        }
    ];

    const chromeBin = whichAny(['google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser']);
    const epubcheckJar = findEpubcheckJar();
    const aceCli = findAceCli();
    const sofficeBin = whichAny(['soffice']);
    const calibreMetaBin = whichAny(['ebook-meta']);
    const calibreConvertBin = whichAny(['ebook-convert']);

    console.log('=== P5-05 Release Verification Versions ===');
    console.log('  os:          ' + (execLine('uname', ['-sr']) || process.platform));
    console.log('  node:        ' + process.version);
    console.log('  chromium:    ' + (chromeBin ? execLine(chromeBin, ['--version']) : 'not found'));
    console.log('  rustc/cargo: ' + (execLine('rustc', ['--version']) || 'missing') + ' / ' + (execLine('cargo', ['--version']) || 'missing'));
    console.log('  tauri-cli:   ' + (execLine('cargo', ['tauri', '--version']) || 'missing'));
    console.log('  java:        ' + ((execLine('java', ['-version']) || 'missing').split(/\r?\n/)[0]));
    console.log('  epubcheck:   ' + (epubcheckJar ? (execLine('java', ['-jar', epubcheckJar, '--version']) || '').split(/\r?\n/)[0] : 'not found'));
    console.log('  daisy ace:   ' + (aceCli ? (execLine(aceCli, ['--version']) || 'installed') : 'not found'));
    console.log('  scribe:      ' + (fs.existsSync(path.join(SCRIBE_REPO, 'src', 'epub.js')) ? execLine('git', ['-C', SCRIBE_REPO, 'rev-parse', '--short', 'HEAD']) : 'not found'));
    console.log('  libreoffice: ' + (sofficeBin ? execLine(sofficeBin, ['--version']) : 'not found'));
    console.log('  calibre:     ' + (calibreMetaBin ? execLine(calibreMetaBin, ['--version']) : 'not found'));

    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prose-release-verify-'));
    try {
        console.log('=== 1. Pure Handoff & Export Releases ===');
        const builtEpubs = {};
        const builtDocxs = {};
        for (const fx of fixtures) {
            const handoff = await EpubHandoff.build(fx.files, {
                uuid: '33333333-3333-4333-8333-333333333333',
                now: '2026-11-29T12:00:00Z'
            });
            assert.equal(handoff.ok, true, fx.name + ' EpubHandoff failed');
            const md = MarkdownExport.build(fx.files, {});
            assert.equal(md.ok, true, fx.name + ' MarkdownExport failed');
            assert.ok(!/\[\[|\/\*|= Mara waits|= The letter/.test(md.markdown), fx.name + ' MD leaked private marks');
            const docx = DocxExport.build(fx.files);
            assert.equal(docx.ok, true, fx.name + ' DocxExport failed');
            const epubPath = path.join(workDir, fx.name + '.epub');
            const docxPath = path.join(workDir, fx.name + '.docx');
            fs.writeFileSync(epubPath, handoff.bytes);
            fs.writeFileSync(docxPath, docx.bytes);
            builtEpubs[fx.name] = epubPath;
            builtDocxs[fx.name] = docxPath;
            console.log('  ok   pure (' + fx.name + '): EPUB ' + handoff.bytes.length + ' B, DOCX ' + docx.bytes.length + ' B, MD ' + md.markdown.length + ' chars');
        }

        console.log('=== 2. EPUBCheck 5.4.0 ===');
        if (!epubcheckJar) {
            console.log('  skip epubcheck: no jar found');
        } else {
            for (const fx of fixtures) {
                const rep = runEpubcheck(epubcheckJar, builtEpubs[fx.name], path.join(workDir, fx.name + '-ec.json'));
                assert.deepEqual(rep.messages, [], fx.name + ' EPUBCheck failed');
                console.log('  ok   epubcheck (' + fx.name + '): 0 errors, 0 warnings');
            }
        }

        console.log('=== 3. DAISY Ace ===');
        if (!aceCli || !chromeBin) {
            console.log('  skip ace: ace-cli or Chrome missing');
        } else {
            for (const fx of fixtures) {
                const outDir = path.join(workDir, fx.name + '-ace');
                child.execFileSync(aceCli, ['-s', '-o', outDir, builtEpubs[fx.name]], {
                    stdio: 'ignore',
                    env: Object.assign({}, process.env, { PUPPETEER_EXECUTABLE_PATH: chromeBin }),
                    timeout: 180000
                });
                const rep = JSON.parse(fs.readFileSync(path.join(outDir, 'report.json'), 'utf8'));
                assert.ok(rep['earl:assertedBy'], 'Ace report missing assertedBy');
                const violations = collectAceViolations(rep);
                const critical = violations.filter((v) => v.impact === 'critical');
                assert.equal(critical.length, 0, fx.name + ' has critical Ace violations: ' + JSON.stringify(critical));
                const unexpected = violations.filter((v) => !/^metadata-access/.test(v.title) && v.title !== 'epub-type-has-matching-role');
                assert.deepEqual(unexpected, [], fx.name + ' unexpected Ace violations');
                console.log('  ok   ace (' + fx.name + '): 0 critical, 0 unexpected content issues (' + violations.length + ' Scribe/EPUB publishing metadata/role notices recorded)');
            }
        }

        console.log('=== 4. Plainchant Scribe Compatibility (Read-Only) ===');
        const scribeEnv = Object.assign({}, process.env, epubcheckJar ? { EPUBCHECK_JAR: epubcheckJar } : {});
        const scribeOut = child.execFileSync(process.execPath, [path.join(__dirname, 'scribe-compat.js')], {
            encoding: 'utf8',
            env: scribeEnv
        });
        process.stdout.write(scribeOut);

        console.log('=== 5. LibreOffice DOCX Oracle ===');
        if (!sofficeBin) {
            console.log('  skip libreoffice: soffice not found');
        } else {
            const profileUrl = pathToFileURL(path.join(workDir, 'lo-profile')).href;
            for (const fx of fixtures) {
                const txtDir = path.join(workDir, fx.name + '-lo-txt');
                const roundDir = path.join(workDir, fx.name + '-lo-round');
                fs.mkdirSync(txtDir);
                fs.mkdirSync(roundDir);
                child.execFileSync(sofficeBin, ['-env:UserInstallation=' + profileUrl, '--headless', '--convert-to', 'txt:Text', '--outdir', txtDir, builtDocxs[fx.name]], { stdio: 'ignore', timeout: 120000 });
                const txt = fs.readFileSync(path.join(txtDir, fx.name + '.txt'), 'utf8');
                assert.ok(txt.includes(fx.expectedChapterTitle), fx.name + ' LibreOffice txt missing heading');
                assert.ok(!/\[\[|\/\*|Mara waits|Secret synopsis/i.test(txt), fx.name + ' LibreOffice txt leaked private marks');
                child.execFileSync(sofficeBin, ['-env:UserInstallation=' + profileUrl, '--headless', '--convert-to', 'docx', '--outdir', roundDir, builtDocxs[fx.name]], { stdio: 'ignore', timeout: 120000 });
                const parsed = await Docx.read(fs.readFileSync(path.join(roundDir, fx.name + '.docx')));
                assert.ok(parsed.blocks.some((b) => b.type === 'heading' && b.level === 1));
                assert.ok(Object.keys(parsed.notes.footnote).length >= 1);
                console.log('  ok   libreoffice (' + fx.name + '): converted .docx -> txt & round-trip .docx cleanly');
            }
        }

        console.log('=== 6. Calibre Reading System CLI ===');
        if (!calibreMetaBin || !calibreConvertBin) {
            console.log('  skip calibre: ebook-meta or ebook-convert not found');
        } else {
            for (const fx of fixtures) {
                const meta = execLine(calibreMetaBin, [builtEpubs[fx.name]]) || '';
                assert.ok(meta.includes(fx.expectedTitle), fx.name + ' Calibre metadata missing title');
                assert.ok(meta.includes(fx.expectedAuthor), fx.name + ' Calibre metadata missing author');
                assert.ok(meta.includes(fx.expectedLang), fx.name + ' Calibre metadata missing language');
                if (fx.expectedPublisher) assert.ok(meta.includes(fx.expectedPublisher), fx.name + ' Calibre metadata missing publisher');
                const txtOut = path.join(workDir, fx.name + '-calibre.txt');
                child.execFileSync(calibreConvertBin, [builtEpubs[fx.name], txtOut], { stdio: 'ignore', timeout: 60000 });
                const text = fs.readFileSync(txtOut, 'utf8');
                for (const word of fx.expectedWords) assert.ok(text.includes(word), fx.name + ' Calibre txt missing ' + word);
                assert.ok(!/\[\[|\/\*|Mara waits|The letter/i.test(text), fx.name + ' Calibre leaked private marks');
                console.log('  ok   calibre (' + fx.name + '): metadata, prose, footnotes verified with zero private leaks');
            }
        }

        console.log('=== 7. Chromium Live Release Fixtures ===');
        if (!chromeBin) {
            console.log('  skip chromium: no Chrome/Chromium binary found');
        } else {
            await verifyChromium(chromeBin, fixtures);
        }

        console.log('=== 8. Linux Desktop .deb Package ===');
        const debPath = path.join(ROOT, 'src-tauri', 'target', 'release', 'bundle', 'deb', 'Plainchant Prose_0.1.0_amd64.deb');
        if (!fs.existsSync(debPath)) {
            console.log('  skip deb: package not built at ' + debPath);
        } else {
            const members = execLine('ar', ['t', debPath]).split(/\r?\n/);
            assert.ok(members.includes('control.tar.gz') || members.includes('control.tar.xz') || members.includes('control.tar.zst'), 'deb missing control archive');
            const dataMember = members.find((m) => /^data\.tar\./.test(m));
            assert.ok(dataMember, 'deb missing data archive');
            const debDir = path.join(workDir, 'deb-inspect');
            fs.mkdirSync(debDir);
            child.execFileSync('ar', ['x', debPath, dataMember], { cwd: debDir, stdio: 'ignore' });
            child.execFileSync('tar', ['-xf', dataMember], { cwd: debDir, stdio: 'ignore' });

            const binPath = path.join(debDir, 'usr', 'bin', 'plainchant-prose');
            const binStat = fs.statSync(binPath);
            assert.ok((binStat.mode & 0o111) !== 0, 'deb binary is not executable');
            assert.equal(fs.readFileSync(binPath).subarray(0, 4).toString('binary'), '\x7fELF', 'deb binary is not ELF');

            const iconPath = path.join(debDir, 'usr', 'share', 'icons', 'hicolor', '512x512', 'apps', 'plainchant-prose.png');
            const dims = pngDimensions(fs.readFileSync(iconPath));
            assert.deepEqual(dims, { width: 512, height: 512 }, 'deb 512x512 icon mismatch');

            const desktopPath = path.join(debDir, 'usr', 'share', 'applications', 'Plainchant Prose.desktop');
            child.execFileSync('desktop-file-validate', [desktopPath], { stdio: 'ignore' });

            assert.equal(
                fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'),
                fs.readFileSync(path.join(ROOT, 'src-tauri', 'dist', 'sw.js'), 'utf8'),
                'staged src-tauri/dist/sw.js differs from root sw.js'
            );
            console.log('  ok   linux deb: ELF binary, 512x512 icon, desktop-file-validate, and clean dist/ verified (' + (fs.statSync(debPath).size / (1024 * 1024)).toFixed(2) + ' MiB)');
        }

        console.log('=== Support & Untested Matrix (D-013) ===');
        console.log('  supported/verified: Linux x86_64 (.deb), Chromium (' + (execLine(chromeBin, ['--version']) || '').trim() + ')');
        console.log('  unsupported/untested: Windows, macOS, Firefox, Safari, mobile browsers, .rpm (rpmbuild absent), .AppImage (appimagetool absent), interactive WebKitGTK chooser/watcher click-through, interactive Calibre ebook-viewer GUI, Foliate, Apple Books, Kindle, Kobo, Thorium, Readium');
    } finally {
        fs.rmSync(workDir, { recursive: true, force: true });
    }
}

main().catch((err) => {
    console.error('  FAIL release-verify:', err);
    process.exitCode = 1;
});
