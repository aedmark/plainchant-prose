/* Dependency-free Chromium IndexedDB suite for P1-04. CDP uses Chrome's inherited pipe file descriptors. */
const child = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..');
const config = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri', 'tauri.conf.json'), 'utf8'));
const csp = config.app && config.app.security && config.app.security.csp;
const mime = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json'
};

function findChrome() {
    if (process.env.CHROME) return process.env.CHROME;
    for (const name of ['google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser']) {
        const found = child.spawnSync('which', [name], { encoding: 'utf8' });
        if (found.status === 0 && found.stdout.trim()) return found.stdout.trim();
    }
    throw new Error('browser not run: no Chrome or Chromium found on PATH or in CHROME');
}

function startServer({ mockNative = false } = {}) {
    const html = '<!doctype html><meta charset="utf-8"><title>Store test</title>' +
        '<script src="/src/store-schema.js"></script><script src="/src/book-recovery.js"></script>' +
        '<script src="/src/store.js"></script><script src="/src/filesync.js"></script><script src="/src/splice.js"></script>' +
        '<script src="/src/zip.js"></script><script src="/src/epub.js"></script><script src="/src/book-archive.js"></script>' +
        '<script src="/src/app/book-persistence.js"></script><script src="/src/app/book-sync.js"></script>' +
        '<script src="/test/store-browser-probe.js"></script>';
    const server = http.createServer(function (req, res) {
        if (server.simulateOffline) {
            req.socket.destroy();
            return;
        }
        const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
        if (mockNative && pathname === '/__folder_bridge.js') {
            res.writeHead(200, { 'Content-Type': mime['.js'], 'Content-Security-Policy': csp });
            res.end('(' + installFolderBridgeFixture.toString() + ')()');
            return;
        }
        if (pathname === '/__store_test.html') {
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': csp,
                'Cache-Control': 'no-store' });
            res.end(html);
            return;
        }
        const file = path.resolve(root, pathname.replace(/^\/+/, '') || 'index.html');
        if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
        fs.readFile(file, function (error, bytes) {
            if (error) { res.writeHead(404); res.end(); return; }
            res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Content-Security-Policy': csp,
                'Cache-Control': 'no-store' });
            res.end(mockNative && pathname === '/app.html'
                ? bytes.toString('utf8').replace('<head>', '<head>\n<script src="/__folder_bridge.js"></script>') : bytes);
        });
    });
    return new Promise(function (resolve, reject) {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', function () { resolve(server); });
    });
}

class CdpPipe {
    constructor(proc) {
        this.proc = proc;
        this.next = 1;
        this.pending = new Map();
        this.buffer = '';
        proc.stdio[4].setEncoding('utf8');
        proc.stdio[4].on('data', (chunk) => this.receive(chunk));
        proc.once('exit', (code) => {
            this.pending.forEach((entry) => entry.reject(new Error('Chromium exited ' + code)));
            this.pending.clear();
        });
    }
    receive(chunk) {
        this.buffer += chunk;
        let boundary;
        while ((boundary = this.buffer.indexOf('\0')) !== -1) {
            const raw = this.buffer.slice(0, boundary);
            this.buffer = this.buffer.slice(boundary + 1);
            if (!raw) continue;
            const message = JSON.parse(raw);
            if (!message.id || !this.pending.has(message.id)) continue;
            const entry = this.pending.get(message.id);
            this.pending.delete(message.id);
            if (message.error) entry.reject(new Error(message.error.message));
            else entry.resolve(message.result || {});
        }
    }
    send(method, params, sessionId) {
        const id = this.next++;
        const message = { id: id, method: method, params: params || {} };
        if (sessionId) message.sessionId = sessionId;
        return new Promise((resolve, reject) => {
            this.pending.set(id, { resolve: resolve, reject: reject });
            this.proc.stdio[3].write(JSON.stringify(message) + '\0');
        });
    }
}

async function page(cdp, url, readyExpression = 'Boolean(window.StoreBrowserTests)') {
    const made = await cdp.send('Target.createTarget', { url: url });
    const attached = await cdp.send('Target.attachToTarget', { targetId: made.targetId, flatten: true });
    const session = attached.sessionId;
    await cdp.send('Runtime.enable', {}, session);
    const limit = Date.now() + 10000;
    while (Date.now() < limit) {
        const ready = await evaluate(cdp, session, readyExpression);
        if (ready) return { targetId: made.targetId, session: session };
        await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error('browser test page did not become ready: ' + url);
}

async function evaluate(cdp, session, expression) {
    const result = await cdp.send('Runtime.evaluate', { expression: expression, awaitPromise: true,
        returnByValue: true, userGesture: true }, session);
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception &&
        result.exceptionDetails.exception.description || result.exceptionDetails.text);
    return result.result && result.result.value;
}

function call(name, args) {
    return 'StoreBrowserTests.' + name + '(' + (args || []).map(JSON.stringify).join(',') + ')';
}

async function verifyBookLibrary(expectedId) {
    const menu = document.getElementById('fileMenuBtn');
    const open = document.getElementById('bookLibraryBtn');
    const status = document.getElementById('bookLibraryStatus');
    const chooseBook = document.getElementById('bookLibrarySelect');
    const chooseFile = document.getElementById('bookSourceSelect');
    const source = document.getElementById('bookLibrarySource');
    const input = document.getElementById('bookImportInput');
    const finished = () => new Promise((resolve) => {
        const observer = new MutationObserver(() => {
            if (bookLibraryBusy) return;
            observer.disconnect();
            resolve();
        });
        observer.observe(status, { childList: true });
    });
    if (!isBookWorkspace()) {
        const report = finished();
        menu.click();
        open.click();
        await report;
    }
    const index = '\uFEFFTitle: Library book\r\nAuthor: Writer\r\nLanguage: en\r\n\r\nz.md\r\na.md\r\n';
    const chapter = '\uFEFF# First\r\n\r\n<img alt="literal">\r\n\nAfter\r\n';
    if (!expectedId) {
        if (chooseBook.options.length !== 1 || chooseBook.value !== 'plainchant-prose-starter') {
            throw new Error('Book library did not start with exactly one sample: ' + status.textContent);
        }
        const bytes = await BookArchive.build([
            { path: 'book.txt', kind: 'text', text: index },
            { path: 'z.md', kind: 'text', text: chapter },
            { path: 'a.md', kind: 'text', text: '# Second\n' },
            { path: 'research/data.bin', kind: 'binary', bytes: new Uint8Array([0, 255]) }
        ]);
        const importFile = async (contents) => {
            const done = finished();
            const transfer = new DataTransfer();
            transfer.items.add(new File([contents], 'fixture.zip', { type: 'application/zip' }));
            input.files = transfer.files;
            input.dispatchEvent(new Event('change', { bubbles: true }));
            await done;
        };
        await importFile(bytes);
        if (!status.textContent.startsWith('Book imported')) throw new Error('Book ZIP import failed: ' + status.textContent);
        if (chooseBook.selectedOptions[0].textContent !== 'Library book') throw new Error('Library title did not come from book.txt');
        if (Array.from(chooseFile.options, (option) => option.value).join() !== 'book.txt,z.md,a.md') throw new Error('Chapters were not listed in book.txt order');
        if (source.textContent !== index) throw new Error('Saved book.txt differs from the imported bytes');
        const bookId = chooseBook.value;
        await importFile('invalid ZIP');
        if (status.textContent.startsWith('Book imported')) throw new Error('An invalid ZIP was reported as imported');
        return bookId;
    }
    if (chooseBook.options.length !== 2 || chooseBook.value !== expectedId) throw new Error('Reopening did not load the imported book beside the starter');
    chooseFile.value = 'z.md';
    chooseFile.dispatchEvent(new Event('change', { bubbles: true }));
    if (source.textContent !== chapter || source.childElementCount) throw new Error('Chapter source lost bytes or rendered as HTML');
    const db = await Store.openBooks(window.indexedDB);
    try {
        const persisted = await Store.loadBook(db.db, expectedId);
        const research = persisted.files.find((file) => file.path === 'research/data.bin');
        if (!research || new Uint8Array(await research.blob.arrayBuffer()).join() !== '0,255') throw new Error('Binary research did not survive import');
    } finally { db.db.close(); }
}

function verifyBookFocus() {
    const header = bookWorkspace.querySelector('.book-workspace-header');
    const navigation = bookWorkspace.querySelector('.book-workspace-nav');
    const source = bookChapterEditor.value;
    const status = bookLibraryStatus.textContent;
    bookChapterEditor.setSelectionRange(3, 7);
    bookFocusBtn.click();
    if (bookFocusBtn.getAttribute('aria-pressed') !== 'true' || getComputedStyle(header).display !== 'none' ||
        getComputedStyle(navigation).display !== 'none' || getComputedStyle(bookSaveBtn).display === 'none' ||
        getComputedStyle(bookDoneBtn).display === 'none' || bookDocumentTitle.clientHeight === 0 ||
        bookLibraryStatus.clientHeight === 0 || bookChapterEditor.clientHeight < 300 || bookChapterEditor !== document.activeElement ||
        bookChapterEditor.selectionStart !== 3 || bookChapterEditor.selectionEnd !== 7) {
        throw new Error('Focus mode did not isolate the chapter and preserve its selection');
    }
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    bookChapterEditor.dispatchEvent(escape);
    if (!escape.defaultPrevented || bookFocusBtn.getAttribute('aria-pressed') !== 'false' ||
        getComputedStyle(header).display === 'none' || getComputedStyle(navigation).display === 'none' ||
        bookChapterEditor.value !== source || bookChapterEditor.selectionStart !== 3 || bookChapterEditor.selectionEnd !== 7 ||
        bookLibraryStatus.textContent !== status || !isBookWorkspace()) {
        throw new Error('Escape did not restore navigation without changing the chapter');
    }
    bookFocusBtn.click();
}

async function verifyBookHints(needsScroll) {
    const hinted = () => bookEditorSurface.classList.contains('book-hinted');
    async function waitForHints() {
        for (let attempt = 0; !hinted() && !bookHintStatus.textContent && attempt < 30; attempt++) {
            await new Promise((resolve) => setTimeout(resolve, 20));
        }
        if (!hinted()) throw new Error('Colour hints did not appear: ' + bookHintStatus.textContent);
    }
    await waitForHints();
    const original = bookChapterEditor.value;
    if (bookHintText.textContent.slice(0, -1) !== original ||
        !bookHintText.querySelector('.book-hint-heading') || !bookHintText.querySelector('.book-hint-private') ||
        bookHintLayer.getAttribute('aria-hidden') !== 'true' || getComputedStyle(bookChapterEditor).color !== 'rgba(0, 0, 0, 0)') {
        throw new Error('The colour layer did not mirror the chapter');
    }
    if (needsScroll) {
        bookChapterEditor.scrollTop = 100;
        bookChapterEditor.dispatchEvent(new Event('scroll'));
        if (!bookChapterEditor.scrollTop || bookHintLayer.scrollTop !== bookChapterEditor.scrollTop) {
            throw new Error('The colour layer did not scroll with the chapter');
        }
    } else if (bookChapterEditor.scrollHeight !== bookChapterEditor.clientHeight) {
        throw new Error('Desktop fixture is too tall to exercise the short-chapter measurement');
    }
    bookHintText.style.lineHeight = '3';
    window.dispatchEvent(new Event('resize'));
    if (hinted() || !bookHintStatus.textContent.includes('did not line up') ||
        bookHintsBtn.getAttribute('aria-pressed') !== 'false' ||
        getComputedStyle(bookChapterEditor).color === 'rgba(0, 0, 0, 0)' || bookChapterEditor.value !== original) {
        throw new Error('Layout drift did not restore the original textarea and explain the fallback');
    }
    bookHintText.style.lineHeight = '';
    bookHintsBtn.click();
    await waitForHints();
    bookHintsBtn.click();
    if (hinted() || bookHintStatus.textContent || bookHintsBtn.getAttribute('aria-pressed') !== 'false') {
        throw new Error('The writer could not turn off colour hints');
    }
    bookHintsBtn.click();
    await waitForHints();
}

function installFolderBridgeFixture() {
    const probe = window.folderBridgeFixture = { calls: [], selection: null, pending: false, missingIndex: false };
    const grants = new Map();
    window.__TAURI_INTERNALS__ = { async invoke(command, args) {
        probe.calls.push(command);
        if (command === 'select_book_folder') {
            if (!probe.selection) return null;
            const authorityId = 'disk-authority-' + (probe.calls.length + 1);
            grants.set(authorityId, args.bookId);
            return { authorityId, displayName: probe.selection, platform: 'linux-tauri' };
        }
        if (command === 'save_working_copy_zip') {
            probe.savedZip = { name: args.name,
                files: await BookArchive.read(Uint8Array.from(atob(args.data), (char) => char.charCodeAt(0))) };
            return true;
        }
        if (!grants.has(args.authorityId)) throw { code: 'folder-authority-invalid' };
        if (command === 'scan_book_folder') {
            if (probe.scanError) throw { code: 'folder-scan-failed' };
            probe.beforeScan?.();
            const entries = probe.contents ? await ProseBookSync.snapshot([...probe.contents.values()], crypto) :
                (probe.entries?.slice() || [{ path: 'book.txt', kind: 'text' }]);
            return { entries: probe.missingIndex ? [] : entries.slice(), warnings: probe.pending || probe.operation || probe.recoveryRecords?.length
                ? [{ code: 'folder-recovery-pending', path: '.plainchant-prose-recovery' }] : [] };
        }
        if (command === 'review_book_recovery') {
            return Promise.all(probe.recoveryRecords.map(async ({ backup, ...entry }) => {
                const file = probe.contents.get(entry.path);
                return { ...entry, currentExact: file ? (await ProseBookSync.fingerprint(file, crypto)).exact : null };
            }));
        }
        if (command === 'resolve_book_recovery') {
            for (const entry of args.entries) {
                const record = probe.recoveryRecords.find(({ operationId }) => operationId === entry.operationId);
                if (args.restore) probe.contents.set(entry.path, record.backup);
            }
            probe.linkAtRecovery = await Store.loadFolderLink(bookLibraryConnection, grants.get(args.authorityId));
            probe.recoveryRecords = [];
            return;
        }
        if (command === 'read_book_entry' || command === 'write_book_entry') {
            const file = probe.contents.get(args.path);
            const mark = file && await ProseBookSync.fingerprint(file, crypto);
            if (command === 'read_book_entry') {
                if (!file) throw { code: 'folder-read-failed' };
                if (args.expectedExact && args.expectedExact !== mark.exact) throw { code: 'folder-changed-before-read' };
                return { ...file, ...mark };
            }
            if (args.expectedExact !== (mark?.exact || null)) throw { code: 'folder-changed-before-write' };
            probe.contents.set(args.path, { path: args.path, kind: args.kind, text: args.text });
            probe.operation = 'test-operation';
            return { operationId: probe.operation };
        }
        if (command === 'finalize_book_operations') {
            if (args.operationIds.join() !== probe.operation) throw new Error('Wrong operation finalized');
            probe.linkAtFinalize = await Store.loadFolderLink(bookLibraryConnection, grants.get(args.authorityId));
            probe.operation = null;
            return;
        }
        if (command === 'release_book_folder' && grants.get(args.authorityId) === args.bookId) {
            grants.delete(args.authorityId);
            return;
        }
        throw new Error('Unexpected native command: ' + command);
    } };
}

async function verifyFolderControls(relifecycle) {
    const probe = window.folderBridgeFixture;
    const bookId = bookLibrarySelect.value;
    const remembered = () => Store.loadFolderLink(bookLibraryConnection, bookId);
    const click = async (button) => {
        if (button.hidden || button.disabled) throw new Error('Folder action was unavailable: ' + button.textContent);
        button.click();
        while (bookLibraryBusy) await new Promise((resolve) => setTimeout(resolve, 10));
    };
    if (bookFolderControls.hidden) throw new Error('Books did not show native folder controls: ' +
        JSON.stringify({ available: ProseNativeFolders.available(), selected: bookLibrarySelect.value, bookFolderId,
            status: bookLibraryStatus.textContent }));
    if (probe.calls.length) throw new Error('Books asked for native access at startup: ' + probe.calls.join());
    if (relifecycle) {
        const prior = await remembered();
        if (!bookFolderLinkBtn.textContent.startsWith('Relink') || bookFolderCheckBtn.hidden === false ||
            !bookFolderStatus.textContent.includes('Harbour') || prior.fingerprints.length !== 1) {
            throw new Error('Restart did not require a fresh grant with the remembered baseline');
        }
        probe.selection = 'A different harbour';
        await click(bookFolderLinkBtn);
        if (!bookFolderStatus.textContent.includes(probe.selection) ||
            JSON.stringify(await remembered()) !== JSON.stringify(prior)) throw new Error('Relink replaced the baseline');
        probe.scanError = true;
        await click(bookFolderCheckBtn);
        if (bookFolderLinkBtn.hidden || !bookFolderLinkBtn.textContent.startsWith('Relink') ||
            probe.calls.join() !== 'select_book_folder,scan_book_folder,scan_book_folder,release_book_folder') {
            throw new Error('A failed scan did not release the grant and require relinking');
        }
        return;
    }

    if (!bookFolderLinkBtn.textContent.startsWith('Link folder')) throw new Error('Unlinked book did not offer Link folder');
    await click(bookFolderLinkBtn);
    if (await remembered()) throw new Error('Cancelled chooser recorded a folder');
    probe.selection = 'Unrelated folder';
    probe.missingIndex = true;
    await click(bookFolderLinkBtn);
    if (await remembered() || !bookFolderStatus.textContent.includes('book.txt') ||
        probe.calls.at(-1) !== 'release_book_folder') throw new Error('A folder without an index kept its grant');

    probe.selection = 'Harbour';
    probe.pending = true;
    await click(bookFolderLinkBtn);
    const meta = await remembered();
    if (!meta || Object.keys(meta).sort().join() !== 'bookId,displayName,fingerprints,platform' ||
        meta.displayName !== 'Harbour' || meta.fingerprints.length || bookFolderRecovery.hidden ||
        JSON.stringify(meta).includes('disk-authority')) throw new Error('Linking persisted authority, set a baseline, or hid recovery');
    probe.pending = probe.missingIndex = false;
    await click(bookFolderCheckBtn);
    if (!bookFolderRecovery.hidden) throw new Error('Checked recovery warning stayed visible after the scan cleared it');
    await click(bookFolderReleaseBtn);
    if (!bookFolderLinkBtn.textContent.startsWith('Relink') || bookFolderLinkBtn.hidden || await remembered() === undefined) {
        throw new Error('Release did not preserve display metadata for relink');
    }
    if (probe.calls.join() !== ['select_book_folder', 'select_book_folder', 'scan_book_folder', 'release_book_folder',
        'select_book_folder', 'scan_book_folder', 'scan_book_folder', 'release_book_folder'].join()) {
        throw new Error('The folder controls requested unexpected native commands');
    }
    const hash = 'sha256:' + 'a'.repeat(64);
    await Store.putFolderLink(bookLibraryConnection, { ...meta,
        fingerprints: [{ path: 'book.txt', kind: 'text', exact: hash, canonical: hash }] });
}

async function verifyFolderComparison() {
    const bookId = bookLibrarySelect.value;
    const probe = window.folderBridgeFixture;
    const db = bookLibraryConnection;
    const before = await Store.loadBook(db, bookId);
    const baseline = await Store.loadFolderLink(db, bookId);
    const bookIndex = before.files.find((file) => file.role === 'index');
    const chapter = before.files.find((file) => file.path.startsWith('01-'));
    const alias = before.files.find((file) => file.path.startsWith('02-'));
    const memoPath = 'research/memo.bin';
    const memo = new Blob([new Uint8Array([1, 2, 3])]);
    const memoMark = await ProseBookSync.fingerprint({ path: memoPath, kind: 'binary', blob: memo }, crypto);
    await Store.applyBookChange(db, { bookId, expectedRevision: before.book.revision, now: Date.now(), putFiles: [
        { path: memoPath, role: 'research', kind: 'binary', blob: memo, fingerprint: memoMark.exact }
    ], removePaths: [] });
    const saved = await Store.loadBook(db, bookId);
    probe.entries = await ProseBookSync.snapshot([
        bookIndex,
        { ...chapter, text: chapter.text.replace(/\n/g, '\r\n') },
        { ...alias, path: alias.path.replace(/\.md$/, '.MD') },
        { path: memoPath, kind: 'binary', bytes: new Uint8Array([3, 2, 1]) },
        { path: '<em>folder-only.md', kind: 'text', text: '# Extra' }
    ], crypto);
    probe.entries = probe.entries.concat(Array.from({ length: 102 }, (_, index) => ({ ...probe.entries[0],
        path: 'extra-' + String(index).padStart(3, '0') + '.md' })));
    probe.pending = true;
    const click = async (button) => {
        button.click();
        while (bookLibraryBusy) await new Promise((resolve) => setTimeout(resolve, 10));
    };
    await click(bookFolderLinkBtn);
    const beforeCompare = probe.calls.length;
    await click(bookFolderCompareBtn);
    const rows = () => new Map(Array.from(bookFolderCompareRows.children, (row) =>
        [row.cells[0].textContent, row.cells[1].textContent]));
    const firstPage = rows();
    if (!bookFolderComparison.classList.contains('active') || document.getElementById('bookFolderCompareRecovery').hidden ||
        !document.getElementById('bookFolderCompareScope').textContent.includes('revision ' + saved.book.revision) ||
        firstPage.size !== 100 || firstPage.has('book.txt') || bookFolderCompareRows.querySelector('em') ||
        firstPage.get('<em>folder-only.md') !== 'Folder only' || firstPage.get(chapter.path) !== 'Line endings only' ||
        firstPage.get(alias.path) !== 'Working copy only · Filename collision' ||
        firstPage.get(alias.path.replace(/\.md$/, '.MD')) !== 'Folder only · Filename collision') {
        throw new Error('Folder differences, safe names, or review context were rendered incorrectly: ' + JSON.stringify({
            open: bookFolderComparison.classList.contains('active'), count: firstPage.size,
            folder: bookFolderStatus.textContent, scope: document.getElementById('bookFolderCompareScope').textContent,
            firstRows: Array.from(firstPage).slice(0, 6)
        }));
    }
    bookFolderCompareNext.click();
    if (rows().get(memoPath) !== 'Different content' || !bookFolderCompareNext.disabled) {
        throw new Error('Comparison paging omitted a binary change');
    }
    bookFolderComparePrev.click();
    bookFolderDifferencesOnly.click();
    if (rows().get('book.txt') !== 'Exact match') throw new Error('Comparison could not display exact matches');
    const after = await Store.loadBook(db, bookId);
    if (probe.calls.slice(beforeCompare).join() !== 'scan_book_folder' || after.book.revision !== saved.book.revision ||
        JSON.stringify(await Store.loadFolderLink(db, bookId)) !== JSON.stringify(baseline)) {
        throw new Error('Comparison used a native write, changed the saved book revision, or rewrote its baseline');
    }
    bookFolderComparison.querySelector('[data-close]').click();
    if (!isBookWorkspace() || document.activeElement !== bookFolderCompareBtn) throw new Error('Closing comparison did not restore focus');
    await click(bookEditBtn);
    const end = bookChapterEditor.value.length;
    bookChapterEditor.setRangeText('\nUncommitted draft.\n', end, end, 'end');
    bookChapterEditor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    await click(bookFolderCompareBtn);
    if (document.getElementById('bookFolderComparePending').hidden || rows().get(chapter.path) !== 'Line endings only') {
        throw new Error('Comparison did not distinguish the saved revision from unsaved edits');
    }
    bookFolderComparison.querySelector('[data-close]').click();
    await click(bookDoneBtn);
    await click(bookFolderReleaseBtn);
}

async function verifyFolderRelinkReview() {
    const probe = window.folderBridgeFixture;
    const db = bookLibraryConnection;
    const bookId = bookLibrarySelect.value;
    const saved = await Store.loadBook(db, bookId);
    const [first, second] = saved.files.filter((file) => file.role === 'chapter');
    const remembered = () => Store.loadFolderLink(db, bookId);
    const clicks = async (button) => {
        if (button.hidden || button.disabled) throw new Error('Review button unavailable: ' + button.id);
        button.click();
        while (bookLibraryBusy) await new Promise((resolve) => setTimeout(resolve, 10));
    };
    const changedNative = () => probe.calls.filter((command) => command === 'write_book_entry' ||
        command === 'finalize_book_operations').length;
    const selectChoices = () => {
        for (const selection of bookFolderReviewRows.querySelectorAll('select')) {
            selection.selectedIndex = 1;
            selection.dispatchEvent(new Event('change'));
        }
    };
    const cancel = () => bookFolderReview.querySelector('[data-close]').click();
    const diskFirst = { ...first, text: first.text.replace(/\n/g, '\r\n') };
    probe.contents = new Map(saved.files.map((file) => [file.path, file]));
    probe.contents.set(first.path, diskFirst);
    const baseline = { ...await remembered(), fingerprints: await ProseBookSync.snapshot([...probe.contents.values()], crypto) };
    await Store.putFolderLink(db, baseline);
    const localEdit = { ...first, text: first.text + '\nReviewed working copy.\n' };
    const diskEdit = { ...second, text: second.text + '\nReviewed folder edit.\n' };
    await Store.applyBookChange(db, { bookId, expectedRevision: saved.book.revision, now: Date.now(),
        putFiles: [localEdit], removePaths: [] });
    probe.contents.set(second.path, diskEdit);
    probe.scanError = false;
    await clicks(bookFolderLinkBtn);
    await clicks(bookFolderReviewBtn);
    if (!bookFolderReview.classList.contains('active') || bookFolderReviewRows.children.length !== 2 ||
        bookFolderReviewRows.querySelectorAll('select').length !== 2 || !bookFolderReviewApply.disabled ||
        !document.getElementById('bookFolderReviewScope').textContent.includes(probe.selection)) {
        throw new Error('Relink review did not show the two three-way differences');
    }
    bookFolderReviewExport.click();
    while (bookFolderReviewExport.disabled) await new Promise((resolve) => setTimeout(resolve, 10));
    if (!probe.savedZip?.name.endsWith('.zip') ||
        probe.savedZip.files.find((file) => file.path === first.path).text !== localEdit.text ||
        changedNative() || !bookFolderReviewApply.disabled) throw new Error('Conflict ZIP modified the synchronization review');
    bookFolderReviewApproval.click();
    if (!bookFolderReviewApply.disabled) throw new Error('Approval alone unlocked apply');
    selectChoices();
    bookFolderReviewApproval.click();
    if (!bookFolderReviewApply.disabled) throw new Error('File choices alone unlocked apply');
    bookFolderReviewApproval.click();
    probe.contents.set(first.path, { ...diskFirst, text: first.text });
    await clicks(bookFolderReviewApply);
    if (!bookFolderStatus.textContent.includes('fresh review') || changedNative() ||
        !FileSync.sameSnapshot(baseline.fingerprints, (await remembered()).fingerprints)) {
        throw new Error('Relink accepted an exact-byte change after review');
    }
    probe.contents.set(first.path, diskFirst);
    await clicks(bookFolderReviewBtn);
    bookFolderReviewApproval.click();
    selectChoices();
    let scansUntilLateEdit = 2;
    probe.beforeScan = () => {
        if (--scansUntilLateEdit === 0) {
            probe.contents.set('outside.md', { path: 'outside.md', kind: 'text', text: '# New external file\n' });
            probe.beforeScan = null;
        }
    };
    await clicks(bookFolderReviewApply);
    if (!bookFolderStatus.textContent.includes('fresh review') || changedNative()) {
        throw new Error('A late change on an unrelated path failed to block reviewed writes');
    }
    probe.contents.delete('outside.md');
    probe.pending = true;
    await clicks(bookFolderReviewBtn);
    bookFolderReviewApproval.click();
    selectChoices();
    if (document.getElementById('bookFolderReviewRecovery').hidden || !bookFolderReviewApply.disabled) {
        throw new Error('Pending native recovery failed to block apply');
    }
    cancel();
    probe.pending = false;
    await clicks(bookEditBtn);
    await clicks(bookFolderReviewBtn);
    bookFolderReviewApproval.click();
    selectChoices();
    if (document.getElementById('bookFolderReviewPending').hidden || !bookFolderReviewApply.disabled) {
        throw new Error('The active editor failed to block apply');
    }
    cancel();
    await clicks(bookDoneBtn);
    await clicks(bookFolderReviewBtn);
    bookFolderReviewApproval.click();
    selectChoices();
    const releaseOtherEditor = await claimBookEditLock(bookId);
    try {
        await clicks(bookFolderReviewApply);
        if (changedNative()) throw new Error('Relink wrote while another editor held the book lock');
    } finally {
        await releaseOtherEditor();
    }
    await clicks(bookFolderReviewBtn);
    bookFolderReviewApproval.click();
    selectChoices();
    await clicks(bookFolderReviewApply);
    const synced = await Store.loadBook(db, bookId);
    const [version] = await Store.loadBookVersions(db, bookId);
    const beforeLoad = version && await Store.loadBookVersion(db, version.id);
    const finalBaseline = await remembered();
    if (!bookFolderStatus.textContent.includes('are synchronized') || changedNative() !== 2 || probe.operation ||
        probe.contents.get(first.path).text !== localEdit.text.replace(/\n/g, '\r\n') ||
        synced.files.find((file) => file.path === second.path).text !== diskEdit.text ||
        beforeLoad?.files.find((file) => file.path === second.path).text !== second.text ||
        !FileSync.sameSnapshot(finalBaseline.fingerprints, await ProseBookSync.snapshot([...probe.contents.values()], crypto)) ||
        !FileSync.sameSnapshot(finalBaseline.fingerprints, probe.linkAtFinalize.fingerprints)) {
        throw new Error('Approved relink did not preserve data, update both copies, and finalize after saving the baseline');
    }
    const acceptDeletion = () => {
        selectChoices();
        const selection = bookFolderReviewRows.querySelector('[aria-label="Choice for ' + second.path + '"]');
        selection.value = 'remove-local';
        selection.dispatchEvent(new Event('change'));
        bookFolderReviewApproval.click();
    };
    probe.contents.delete(second.path);
    await clicks(bookFolderReviewBtn);
    acceptDeletion();
    await clicks(bookFolderReviewApply);
    if (!bookFolderStatus.textContent.includes('still lists a deleted chapter') ||
        (await Store.loadBook(db, bookId)).book.revision !== synced.book.revision) {
        throw new Error('A deleted chapter was accepted while the index still pointed at it');
    }
    const index = probe.contents.get('book.txt');
    probe.contents.set('book.txt', { ...index, text: index.text.replace(second.path + '\n', '') });
    await clicks(bookFolderReviewBtn);
    acceptDeletion();
    await clicks(bookFolderReviewApply);
    const [beforeDeletion] = await Store.loadBookVersions(db, bookId);
    if (!bookFolderStatus.textContent.includes('are synchronized') ||
        (await Store.loadBook(db, bookId)).files.some((file) => file.path === second.path) ||
        !(await Store.loadBookVersion(db, beforeDeletion.id)).files.some((file) => file.path === second.path) ||
        changedNative() !== 2) throw new Error('Accepting a folder deletion did not preserve a prior working-copy version');
}

async function verifyFirstFolderBaseline() {
    const probe = window.folderBridgeFixture;
    const db = bookLibraryConnection;
    const bookId = bookLibrarySelect.value;
    const saved = await Store.loadBook(db, bookId);
    const chapter = saved.files.find((file) => file.role === 'chapter');
    const remembered = () => Store.loadFolderLink(db, bookId);
    const click = async (button) => {
        if (button.hidden || button.disabled) throw new Error('Setup button unavailable: ' + button.id);
        button.click();
        while (bookLibraryBusy) await new Promise((resolve) => setTimeout(resolve, 10));
    };
    const cancel = () => bookFolderComparison.querySelector('[data-close]').click();
    const crlfChapter = { ...chapter, text: chapter.text.replace(/\n/g, '\r\n') };
    probe.selection = 'Initial folder';
    probe.contents = new Map(saved.files.map((file) => [file.path, file]));
    probe.contents.set(chapter.path, { ...chapter, text: chapter.text + '\nDifferent folder content.\n' });
    await click(bookFolderLinkBtn);
    await click(bookFolderSetupBtn);
    if (!bookFolderComparison.classList.contains('active') || !bookFolderSetupSave.disabled ||
        !bookFolderCompareRows.textContent.includes('Different content') || (await remembered()).fingerprints.length) {
        throw new Error('Different copies made the first baseline available');
    }
    cancel();
    probe.contents.set(chapter.path, crlfChapter);
    await click(bookFolderSetupBtn);
    if (bookFolderSetupSave.disabled || !bookFolderCompareRows.textContent.includes('Line endings only') ||
        (await remembered()).fingerprints.length) throw new Error('Newline-only setup was unavailable or saved automatically');
    probe.contents.set(chapter.path, chapter);
    await click(bookFolderSetupSave);
    if (!bookFolderStatus.textContent.includes('fresh review') || (await remembered()).fingerprints.length) {
        throw new Error('An exact-byte change after setup review did not block saving the baseline');
    }
    probe.contents.set(chapter.path, crlfChapter);
    probe.pending = true;
    await click(bookFolderSetupBtn);
    if (!bookFolderSetupSave.disabled || document.getElementById('bookFolderCompareRecovery').hidden) {
        throw new Error('Initial baseline ignored folder recovery');
    }
    cancel();
    probe.pending = false;
    localStorage.setItem(BookRecovery.key(bookId), '{}');
    await click(bookFolderSetupBtn);
    if (!bookFolderSetupSave.disabled || document.getElementById('bookFolderComparePending').hidden) {
        throw new Error('Initial baseline ignored working-copy recovery');
    }
    cancel();
    localStorage.removeItem(BookRecovery.key(bookId));
    await click(bookFolderSetupBtn);
    await click(bookFolderSetupSave);
    const baseline = await remembered();
    const after = await Store.loadBook(db, bookId);
    if (!bookFolderSetupBtn.hidden || bookFolderReviewBtn.hidden || document.activeElement !== bookFolderReviewBtn ||
        !bookFolderStatus.textContent.includes('baseline is saved') || after.book.revision !== saved.book.revision ||
        after.files.find((file) => file.path === chapter.path).text !== chapter.text ||
        probe.contents.get(chapter.path).text !== crlfChapter.text ||
        !FileSync.sameSnapshot(baseline.fingerprints, await ProseBookSync.snapshot([...probe.contents.values()], crypto)) ||
        probe.calls.some((command) => !['select_book_folder', 'scan_book_folder'].includes(command))) {
        throw new Error('Initial setup did not store only the folder fingerprint baseline');
    }
    const second = await Promise.allSettled([
        Store.establishFolderBaseline(db, { ...baseline, displayName: 'A competing selection' }, saved.book.revision)
    ]);
    if (second[0].status !== 'rejected' || second[0].reason.code !== 'folder-review-stale' ||
        (await remembered()).displayName !== baseline.displayName) {
        throw new Error('Storage allowed an initial baseline to replace an established one');
    }
}

async function verifyFolderRecovery() {
    const probe = window.folderBridgeFixture;
    const db = bookLibraryConnection;
    const bookId = bookLibrarySelect.value;
    const saved = await Store.loadBook(db, bookId);
    const chapter = saved.files.find((file) => file.role === 'chapter');
    const baseline = await Store.loadFolderLink(db, bookId);
    const beforeExact = baseline.fingerprints.find((entry) => entry.path === chapter.path).exact;
    const backup = { ...chapter, text: chapter.text.replace(/\n/g, '\r\n') };
    const result = { ...chapter, text: chapter.text + '\nInterrupted write.\n' };
    const afterExact = (await ProseBookSync.fingerprint(result, crypto)).exact;
    const record = { operationId: 'operation-test', path: chapter.path, beforeExact, afterExact, backupMatches: true, backup };
    const click = async (button) => {
        if (button.hidden || button.disabled) throw new Error('Recovery button unavailable: ' + button.id);
        button.click();
        while (bookLibraryBusy) await new Promise((resolve) => setTimeout(resolve, 10));
    };
    probe.selection = 'Recovered folder';
    probe.contents = new Map(saved.files.map((file) => [file.path, file]));
    probe.contents.set(chapter.path, result);
    probe.recoveryRecords = [{ ...record, beforeExact: 'sha256:' + '1'.repeat(64) }];
    await click(bookFolderLinkBtn);
    await click(bookFolderRecoverBtn);
    if (!recoveryRestore.disabled || !recoveryFinish.disabled) throw new Error('A forged before image could be restored');
    recoveryDialog.querySelector('[data-close]').click();
    probe.recoveryRecords = [record];
    await click(bookFolderRecoverBtn);
    if (recoveryRestore.disabled || !recoveryFinish.disabled || !recoveryFiles.textContent.includes('Matches the recorded write')) {
        throw new Error('The recovery review did not offer the verified baseline restoration');
    }
    probe.contents.set(chapter.path, { ...result, text: 'New external edit' });
    await click(recoveryRestore);
    if (!bookFolderStatus.textContent.includes('fresh review') || probe.calls.includes('resolve_book_recovery')) {
        throw new Error('Recovery reused an approval after the live file changed');
    }
    probe.contents.set(chapter.path, result);
    await click(bookFolderRecoverBtn);
    await click(recoveryRestore);
    if (probe.contents.get(chapter.path).text !== backup.text || !bookFolderRecoverBtn.hidden ||
        !FileSync.sameSnapshot(baseline.fingerprints, probe.linkAtRecovery.fingerprints)) {
        throw new Error('Recovery did not restore the exact baseline before image');
    }
    await Store.applyBookChange(db, { bookId, expectedRevision: saved.book.revision, now: Date.now(),
        putFiles: [result], removePaths: [] });
    probe.contents.set(chapter.path, result);
    probe.recoveryRecords = [record];
    await click(bookFolderCheckBtn);
    await click(bookFolderRecoverBtn);
    await click(recoveryFinish);
    if (!bookFolderRecoverBtn.hidden || probe.contents.get(chapter.path).text !== result.text ||
        !FileSync.sameSnapshot(probe.linkAtRecovery.fingerprints, await ProseBookSync.snapshot([...probe.contents.values()], crypto))) {
        throw new Error('Recovery did not save the completed baseline before finalizing the journal');
    }
}

async function verifyBookBinder() {
    await openBookLibrary('starter');
    const waitIdle = async () => {
        for (let i = 0; i < 60 && bookLibraryBusy; i++) await new Promise((r) => setTimeout(r, 25));
        if (bookLibraryBusy) throw new Error('Book library stayed busy');
    };
    const origIndex = bookSourceFiles.get('book.txt').text;
    const origCh1 = bookSourceFiles.get('01-the-empty-pier.md').text;
    const origCh2 = bookSourceFiles.get('02-the-lantern.md').text;
    const items = Array.from(bookBinderList.querySelectorAll('.book-binder-select')).map((el) => el.textContent);
    if (!items.includes('Part: The Harbour') || !items.includes('The Empty Pier') ||
        !items.includes('Mara finds a message where the ferry should be.') || !items.includes('The Lantern')) {
        throw new Error('Binder did not render expected parts, chapters, and scenes: ' + JSON.stringify(items));
    }

    const ch1Down = bookBinderList.querySelector('[data-binder-kind="chapter"][data-path="01-the-empty-pier.md"] .book-binder-actions button:nth-child(2)');
    ch1Down.click();
    await new Promise((r) => setTimeout(r, 40));
    await waitIdle();
    const reordered = bookSourceFiles.get('book.txt').text;
    if (reordered.indexOf('02-the-lantern.md') > reordered.indexOf('01-the-empty-pier.md')) {
        throw new Error('Chapter move down did not reorder book.txt (status: ' + bookLibraryStatus.textContent + ')');
    }
    bookBinderUndoBtn.click();
    await new Promise((r) => setTimeout(r, 40));
    await waitIdle();
    if (bookSourceFiles.get('book.txt').text !== origIndex) throw new Error('Binder undo did not restore book.txt');

    const scene2Down = bookBinderList.querySelector('[data-binder-kind="scene"][data-path="01-the-empty-pier.md"][data-scene-index="1"] .book-binder-actions button:nth-child(2)');
    scene2Down.click();
    await new Promise((r) => setTimeout(r, 40));
    await waitIdle();
    await new Promise((r) => setTimeout(r, 40));
    if (!bookBinderStatus.textContent) throw new Error('Binder did not announce scene move');
    if (Prose.parseChapter(bookSourceFiles.get('01-the-empty-pier.md').text, '01-the-empty-pier.md').scenes.length !== 1 ||
        Prose.parseChapter(bookSourceFiles.get('02-the-lantern.md').text, '02-the-lantern.md').scenes.length !== 2) {
        throw new Error('Cross-chapter scene move did not update both chapters');
    }
    if ((await Store.loadBookIntents(bookLibraryConnection, bookLibrarySelect.value)).length !== 0) {
        throw new Error('Cross-chapter scene move left an unfinalized intent');
    }
    bookBinderUndoBtn.click();
    await new Promise((r) => setTimeout(r, 40));
    await waitIdle();
    if (bookSourceFiles.get('01-the-empty-pier.md').text !== origCh1 ||
        bookSourceFiles.get('02-the-lantern.md').text !== origCh2) {
        throw new Error('Cross-chapter scene move undo did not restore both chapters identically');
    }

    bookEditBtn.click();
    await new Promise((r) => setTimeout(r, 40));
    await waitIdle();
    bookChapterEditor.value += '\n* * *\n= Live scene\n\nLive text.\n';
    bookChapterEditor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    await new Promise((r) => setTimeout(r, 250));
    const liveItems = Array.from(bookBinderList.querySelectorAll('.book-binder-scene .book-binder-select')).map((el) => el.textContent);
    if (!liveItems.includes('Live scene')) throw new Error('Live chapter edit did not update binder scenes');
    bookDoneBtn.click();
    await new Promise((r) => setTimeout(r, 40));
    await waitIdle();
}

async function main() {
    if (typeof csp !== 'string' || !csp) throw new Error('src-tauri/tauri.conf.json has no page CSP');
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'prose-store-browser-'));
    const server = await startServer();
    const origin = 'http://127.0.0.1:' + server.address().port;
    const proc = child.spawn(findChrome(), ['--headless=new', '--no-sandbox', '--disable-gpu',
        '--disable-dev-shm-usage', '--user-data-dir=' + profile, '--remote-debugging-pipe', 'about:blank'],
    { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
    let stderr = '';
    proc.stderr.on('data', function (chunk) { stderr += chunk; });
    const cdp = new CdpPipe(proc);
    const timer = setTimeout(function () { proc.kill('SIGKILL'); }, 60000);
    try {
        const a = await page(cdp, origin + '/__store_test.html');
        const checks = await evaluate(cdp, a.session, call('freshAndRecovery', ['p104']));
        checks.forEach(function (name) { console.log('  ok   indexeddb: ' + name); });

        const b = await page(cdp, origin + '/__store_test.html');
        await evaluate(cdp, a.session, call('seedRace', ['p104-race']));
        const race = await Promise.all([
            evaluate(cdp, a.session, call('race', ['p104-race'])),
            evaluate(cdp, b.session, call('race', ['p104-race']))
        ]);
        race.sort();
        if (JSON.stringify(race) !== JSON.stringify(['book-revision-conflict', 'won'])) {
            throw new Error('two-tab race did not produce one winner and one revision conflict: ' + JSON.stringify(race));
        }
        console.log('  ok   indexeddb: two-tab revision race');

        const persistence = await evaluate(cdp, a.session, call('persistence', ['p105']));
        persistence.forEach(function (name) { console.log('  ok   persistence: ' + name); });

        const sync = await evaluate(cdp, a.session, call('folderSync', ['p106']));
        sync.forEach(function (name) { console.log('  ok   folder sync: ' + name); });

        const transfer = await evaluate(cdp, a.session, call('bookTransfer'));
        transfer.forEach(function (name) { console.log('  ok   book transfer: ' + name); });
        await evaluate(cdp, a.session, call('textareaSourceRange'));
        console.log('  ok   editor source: Chromium textarea offsets splice the original mixed-newline chapter');

        await evaluate(cdp, a.session, call('seedCrash', ['p105-crash']));
        await cdp.send('Target.closeTarget', { targetId: a.targetId });
        const recoveredPage = await page(cdp, origin + '/__store_test.html');
        const recovered = await evaluate(cdp, recoveredPage.session, call('recoverCrash', ['p105-crash']));
        if (recovered.status !== 'recovered' || recovered.revision !== 1 ||
            recovered.one !== '# One\n\nRecovered one.\n' || recovered.two !== '# Two\n\nRecovered two.\n' ||
            recovered.bufferPresent) throw new Error('forced-close recovery failed: ' + JSON.stringify(recovered));
        console.log('  ok   persistence: forced target close and multi-file restart recovery');

        await evaluate(cdp, recoveredPage.session, call('holdV2', ['p104-blocked']));
        const blockedPromise = evaluate(cdp, b.session, call('openResult', ['p104-blocked']));
        const blocked = await blockedPromise;
        if (blocked.status !== 'blocked') throw new Error('blocked upgrade returned ' + JSON.stringify(blocked));
        await evaluate(cdp, recoveredPage.session, 'StoreBrowserTests.closeHeld()');
        console.log('  ok   indexeddb: blocked upgrade is explicit');

        const v3 = await evaluate(cdp, b.session, call('openResult', ['p104-versionchange']));
        if (v3.status !== 'ready') throw new Error('versionchange seed did not open');
        await evaluate(cdp, recoveredPage.session, call('holdStoreConnection', ['p104-versionchange']));
        await evaluate(cdp, b.session, call('upgradeRaw', ['p104-versionchange']));
        const state = await evaluate(cdp, recoveredPage.session, 'StoreBrowserTests.versionChangeState()');
        if (!state.notified || !state.closed) throw new Error('versionchange did not close the old connection');
        console.log('  ok   indexeddb: versionchange closes stale connection');

        const quotaServer = await startServer();
        const quotaOrigin = 'http://127.0.0.1:' + quotaServer.address().port;
        try {
            const quotaPage = await page(cdp, quotaOrigin + '/__store_test.html');
            await cdp.send('Storage.overrideQuotaForOrigin', { origin: quotaOrigin, quotaSize: 1024 },
                quotaPage.session);
            const quota = await evaluate(cdp, quotaPage.session, call('quota', ['p104-quota']));
            if (quota !== 'storage-quota') throw new Error('quota exhaustion returned ' + JSON.stringify(quota));
            console.log('  ok   indexeddb: Chromium quota exhaustion is classified');
        } finally {
            await new Promise((resolve) => quotaServer.close(resolve));
        }
        const appUrl = origin + '/app.html';
        const appReady = 'document.readyState === "complete" && typeof whenReady === "function" && whenReady().then(() => true)';
        const invoke = (target, id) => evaluate(cdp, target.session, `(async () => {
            document.getElementById(${JSON.stringify(id)}).click();
            while (bookLibraryBusy) await new Promise((resolve) => setTimeout(resolve, 10));
            return bookLibraryStatus.textContent;
        })()`);
        const focusProbe = '(' + verifyBookFocus.toString() + ')()';
        const [app, concurrentStartup] = await Promise.all([page(cdp, appUrl, appReady), page(cdp, appUrl, appReady)]);
        const sampleCheck = `(async () => {
            if (!isBookWorkspace() || bookWorkspace.tagName !== 'MAIN' || bookLibrarySelect.value !== 'plainchant-prose-starter' ||
                bookLibrarySelect.options.length !== 1 || bookSourceSelect.value !== '01-the-empty-pier.md' ||
                !bookLibrarySource.textContent.startsWith('# The Empty Pier') || editor.value || bookEditBtn.hidden ||
                !bookFocusBtn.hidden || !bookFolderControls.hidden) {
                throw new Error('Fresh launch did not open the sample chapter');
            }
            if (getComputedStyle(bookWorkspace).display === 'none' ||
                Array.from(document.querySelectorAll('.mobile-bar, .pane-void, .pane-canvas')).some((pane) =>
                    getComputedStyle(pane).display !== 'none')) throw new Error('Books did not replace the old workspace');
            const snapshot = await Store.loadBook(bookLibraryConnection, bookLibrarySelect.value);
            const files = Object.fromEntries(snapshot.files.map((file) => [file.path, file.text]));
            const parsed = Prose.parseBook(files);
            if (Object.keys(files).sort().join() !== '01-the-empty-pier.md,02-the-lantern.md,book.txt' || parsed.exportBlocking) {
                throw new Error('Starter is not an unambiguous Prose book');
            }
        })()`;
        await Promise.all([app, concurrentStartup].map((target) => evaluate(cdp, target.session, sampleCheck)));
        await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1,
            mobile: false }, concurrentStartup.session);
        await evaluate(cdp, concurrentStartup.session, `(() => {
            if (bookWorkspace.scrollWidth > bookWorkspace.clientWidth || bookLibrarySource.clientHeight < 300) {
                throw new Error('The narrow Books workspace clipped or collapsed the writing surface');
            }
        })()`);
        if (await invoke(concurrentStartup, 'bookEditBtn') !== 'Editing chapter source') throw new Error('Could not edit at narrow width');
        await evaluate(cdp, concurrentStartup.session, '(' + verifyBookHints.toString() + ')(true)');
        await evaluate(cdp, concurrentStartup.session, focusProbe);
        await invoke(concurrentStartup, 'bookDoneBtn');
        if (!(await evaluate(cdp, concurrentStartup.session, '!bookWorkspace.classList.contains("book-focus") && bookFocusBtn.hidden'))) {
            throw new Error('Done editing did not reset focus mode');
        }
        await cdp.send('Target.closeTarget', { targetId: concurrentStartup.targetId });
        await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 915, deviceScaleFactor: 1,
            mobile: false }, app.session);
        await evaluate(cdp, app.session, `(async () => {
            bookPreviewBtn.click();
            await new Promise(requestAnimationFrame);
            if (!bookLibrarySource.hidden || bookReadingPreview.hidden ||
                bookPreviewBtn.getAttribute('aria-pressed') !== 'true' ||
                bookPreviewContent.querySelector('h1')?.textContent !== 'The Empty Pier' ||
                !bookPreviewContent.querySelector('hr') || !bookPreviewContent.querySelector('blockquote') ||
                bookPreviewContent.querySelector('em')?.textContent !== 'three winters' ||
                /Mara finds a message|Mara keeps the shell/.test(bookPreviewContent.textContent)) {
                throw new Error('Saved chapter preview omitted printable structure or showed private text');
            }
            bookPreviewBtn.click();
            if (bookLibrarySource.hidden || !bookReadingPreview.hidden) throw new Error('Saved source did not return');
        })()`);
        if (await invoke(app, 'bookEditBtn') !== 'Editing chapter source') throw new Error('Could not open the desktop hint fixture');
        await evaluate(cdp, app.session, '(' + verifyBookHints.toString() + ')(false)');
        await cdp.send('Target.activateTarget', { targetId: app.targetId });
        await evaluate(cdp, app.session, `(async () => {
            bookPreviewBtn.click();
            await new Promise(requestAnimationFrame);
            const preview = bookReadingPreview.getBoundingClientRect();
            const source = bookChapterEditor.getBoundingClientRect();
            if (bookChapterEditor.hidden || bookReadingPreview.hidden || preview.left < source.right ||
                preview.top !== source.top) throw new Error('Desktop preview did not open beside the chapter');
            window.previousPreviewHeading = bookPreviewContent.firstElementChild;
            bookChapterEditor.focus();
            bookChapterEditor.setSelectionRange(bookChapterEditor.value.length, bookChapterEditor.value.length);
        })()`);
        await cdp.send('Input.insertText', { text: '\n<img src="x" onerror="alert(1)"> **New line**[^one]\n\n' +
            '/* private cut text */\n\n[^one]: A source note.\n' }, app.session);
        await evaluate(cdp, app.session, `(async () => {
            await new Promise(requestAnimationFrame);
            if (bookPreviewContent.firstElementChild !== window.previousPreviewHeading ||
                bookPreviewContent.querySelector('strong')?.textContent !== 'New line' ||
                !bookPreviewContent.textContent.includes('<img src="x" onerror="alert(1)">') ||
                bookPreviewContent.querySelector('img') || bookPreviewContent.textContent.includes('private cut text') ||
                document.activeElement !== bookChapterEditor) {
                throw new Error('Live preview failed to patch the edited blocks or escape the source');
            }
            const link = bookPreviewContent.querySelector('[role="doc-noteref"]');
            link?.click();
            if (document.activeElement.id !== 'note-one' || document.activeElement.textContent !== 'A source note.' ||
                location.hash) throw new Error('The footnote link did not focus the in-preview endnote');

            const root = document.documentElement;
            const previousTheme = root.dataset.theme;
            const luminance = (color) => color.match(/\\d+/g).slice(0, 3).map(Number)
                .map((n) => n / 255).map((n) => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)
                .reduce((total, n, i) => total + n * [0.2126, 0.7152, 0.0722][i], 0);
            for (const theme of ['light', 'dark']) {
                root.dataset.theme = theme;
                const bg = luminance(getComputedStyle(bookReadingPreview).backgroundColor);
                const colors = [getComputedStyle(bookReadingPreview).color, getComputedStyle(link).color];
                if (colors.some((color) => {
                    const fg = luminance(color);
                    return (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05) < 4.5;
                })) throw new Error('Preview contrast is below 4.5 in ' + theme);
            }
            root.dataset.theme = previousTheme;
            bookChapterEditor.focus();
            bookChapterEditor.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
            await new Promise(requestAnimationFrame);
            if (bookPreviewContent.firstElementChild !== window.previousPreviewHeading ||
                bookPreviewContent.textContent.includes('New line') || bookChapterEditor.value.includes('New line')) {
                throw new Error('Undo did not update the preview and the chapter together');
            }
        })()`);
        await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1,
            mobile: false }, app.session);
        await evaluate(cdp, app.session, `(async () => {
            await new Promise(requestAnimationFrame);
            const preview = bookReadingPreview.getBoundingClientRect();
            const source = bookChapterEditor.getBoundingClientRect();
            if (preview.top < source.bottom || preview.height < 100 || bookWorkspace.scrollWidth > bookWorkspace.clientWidth) {
                throw new Error('Narrow preview clipped or failed to stack: ' + JSON.stringify({
                    preview, source, viewport: innerWidth, width: bookWorkspace.scrollWidth
                }));
            }
            bookFocusBtn.click();
            if (!bookReadingPreview.hidden || !bookPreviewBtn.hidden || bookChapterEditor.hidden)
                throw new Error('Focus mode left the reading preview visible');
            bookFocusBtn.click();
            if (bookReadingPreview.hidden) throw new Error('Leaving focus mode did not restore the preview');
            bookSourceSelect.value = 'book.txt';
            bookSourceSelect.dispatchEvent(new Event('change'));
            if (!bookReadingPreview.hidden || !bookPreviewBtn.hidden || bookLibrarySource.hidden)
                throw new Error('The book index opened in chapter preview');
            bookSourceSelect.value = '02-the-lantern.md';
            bookSourceSelect.dispatchEvent(new Event('change'));
            await new Promise(requestAnimationFrame);
            if (bookReadingPreview.hidden || bookPreviewContent.firstElementChild.textContent !== 'The Lantern' ||
                bookReadingPreview.scrollTop !== 0) throw new Error('Preview did not switch to the selected chapter');
            bookPreviewBtn.click();
        })()`);
        await invoke(app, 'bookDoneBtn');
        console.log('  ok   reading preview: live edits, unchanged blocks, private text, footnotes, theme contrast, and responsive layout');
        await evaluate(cdp, app.session, `Promise.race([navigator.serviceWorker.ready.then(() => true),
            new Promise((resolve, reject) => setTimeout(() => reject(new Error('Offline cache did not activate')), 5000))])`);
        server.simulateOffline = true;
        try {
            const offlinePage = await page(cdp, appUrl + '?offline-preview=1', appReady);
            await evaluate(cdp, offlinePage.session, `(async () => {
                bookPreviewBtn.click();
                await new Promise(requestAnimationFrame);
                if (!navigator.serviceWorker.controller || bookReadingPreview.hidden ||
                    bookPreviewContent.querySelector('h1')?.textContent !== 'The Empty Pier') {
                    throw new Error('A fresh offline page could not open the saved starter preview');
                }
            })()`);
            await cdp.send('Target.closeTarget', { targetId: offlinePage.targetId });
        } finally {
            server.simulateOffline = false;
        }
        console.log('  ok   reading preview: a fresh offline page shows the saved starter chapter');
        console.log('  ok   book editor: parser hints align, scroll, fall back to visible text, and retry');
        console.log('  ok   starter book: simultaneous first launches open one valid Prose manuscript');
        const libraryProbe = '(' + verifyBookLibrary.toString() + ')';
        const bookId = await evaluate(cdp, app.session, libraryProbe + '()');
        await cdp.send('Target.closeTarget', { targetId: app.targetId });
        const reopened = await page(cdp, appUrl, appReady);
        await evaluate(cdp, reopened.session, libraryProbe + '(' + JSON.stringify(bookId) + ')');
        console.log('  ok   book library: ZIP import, invalid ZIP refusal, and exact saved source after a fresh page');

        const editing = await invoke(reopened, 'bookEditBtn');
        if (editing !== 'Editing chapter source') throw new Error('Chapter did not become editable: ' + editing);
        await evaluate(cdp, reopened.session, `(() => {
            const file = bookSourceFiles.get(bookSourceSelect.value);
            const raw = file.text;
            const editor = bookChapterEditor;
            const start = editor.value.indexOf('After');
            const shortcut = (code) => editor.dispatchEvent(new KeyboardEvent('keydown', {
                code, altKey: true, shiftKey: true, bubbles: true, cancelable: true
            }));
            const undo = () => editor.dispatchEvent(new KeyboardEvent('keydown', {
                key: 'z', ctrlKey: true, bubbles: true, cancelable: true
            }));
            editor.setSelectionRange(start, start + 5);
            shortcut('KeyN');
            if (!file.text.includes('[[After]]') || editor.value.slice(editor.selectionStart, editor.selectionEnd) !== 'After')
                throw new Error('The note helper did not preserve its selection');
            undo();
            shortcut('KeyB');
            if (!file.text.includes('/*After*/')) throw new Error('The boneyard helper did not insert paired marks');
            undo();
            const blank = editor.value.indexOf('\\n\\n') + 1;
            editor.setSelectionRange(blank, blank);
            shortcut('KeyS');
            if (!file.text.includes('\\r\\n* * *\\r\\n')) throw new Error('The scene helper changed newline style or missed the blank line');
            undo();
            if (file.text !== raw) throw new Error('Typing helper undo failed to restore exact chapter bytes');
        })()`);
        console.log('  ok   book editor: typing helpers insert Prose marks and undo to exact source');
        await evaluate(cdp, reopened.session, `(() => {
            bookWorkspace.querySelector('header').click();
            bookWorkspace.querySelector('aside').click();
            bookWorkspace.click();
            bookChapterEditor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            if (!isBookWorkspace() || bookChapterEditor.hidden || bookChapterEditor.readOnly) {
                throw new Error('The Books workspace or chapter editor was dismissed');
            }
            document.getElementById('bookLegacyBtn').click();
            if (!libraryModal.classList.contains('active')) throw new Error('Legacy projects did not open explicitly');
            libraryModal.click();
            if (libraryModal.classList.contains('active') || !isBookWorkspace() || bookChapterEditor.readOnly) {
                throw new Error('Closing Legacy projects took the writer out of Books');
            }
        })()`);
        await evaluate(cdp, reopened.session, focusProbe);
        const otherTab = await page(cdp, appUrl, appReady);
        await evaluate(cdp, otherTab.session, libraryProbe + '(' + JSON.stringify(bookId) + ')');
        const refused = await invoke(otherTab, 'bookEditBtn');
        if (!refused.includes('another tab') || !(await evaluate(cdp, otherTab.session, 'bookChapterEditor.hidden'))) {
            throw new Error('Another tab acquired the editor: ' + refused);
        }
        await cdp.send('Target.activateTarget', { targetId: reopened.targetId });
        await evaluate(cdp, reopened.session, `(() => {
            bookChapterEditor.focus();
            const start = bookChapterEditor.value.indexOf('literal');
            bookChapterEditor.setSelectionRange(start, start + 'literal'.length);
        })()`);
        await cdp.send('Input.insertText', { text: 'updated' }, reopened.session);
        await evaluate(cdp, reopened.session, `(() => {
            const key = (value, shiftKey = false) => bookChapterEditor.dispatchEvent(new KeyboardEvent('keydown', {
                key: value, ctrlKey: true, shiftKey, bubbles: true, cancelable: true
            }));
            if (!bookChapterEditor.value.includes('updated')) throw new Error('Native input did not reach the chapter');
            key('z');
            if (!bookChapterEditor.value.includes('literal') || bookChapterEditor.selectionEnd - bookChapterEditor.selectionStart !== 7) {
                throw new Error('Undo did not restore source and selection');
            }
            key('z', true);
            if (!bookChapterEditor.value.includes('updated')) throw new Error('Redo did not restore the chapter edit');
            const start = bookChapterEditor.value.indexOf('updated');
            bookChapterEditor.setSelectionRange(start, start + 'updated'.length);
            key('b');
            if (!bookChapterEditor.value.includes('**updated**')) throw new Error('Bold did not use the chapter source path');
            key('z');
            if (bookChapterEditor.value.includes('**updated**')) throw new Error('Undo did not restore the source before Bold');
        })()`);
        await evaluate(cdp, reopened.session, `(async () => {
            while (bookLibraryStatus.textContent === 'Unsaved changes' || bookLibraryStatus.textContent === 'Saving locally…') {
                await new Promise((resolve) => setTimeout(resolve, 25));
            }
            if (bookLibraryStatus.textContent !== 'Saved locally') throw new Error('Chapter did not autosave: ' + bookLibraryStatus.textContent);
            const snapshot = await Store.loadBook(bookLibraryConnection, ${JSON.stringify(bookId)});
            const byPath = new Map(snapshot.files.map((file) => [file.path, file]));
            if (byPath.get('z.md').text !== '\\uFEFF# First\\r\\n\\r\\n<img alt="updated">\\r\\n\\nAfter\\r\\n' ||
                byPath.get('a.md').revision !== 0 || byPath.get('book.txt').revision !== 0 ||
                byPath.get('research/data.bin').revision !== 0) throw new Error('Autosave rewrote untouched source or files');
        })()`);
        await invoke(reopened, 'bookDoneBtn');
        if (await evaluate(cdp, reopened.session, 'bookWorkspace.classList.contains("book-focus")')) {
            throw new Error('Focus mode survived the end of the desktop editing session');
        }
        console.log('  ok   book editor: focus mode preserves selection, supports Escape, and resets at desktop and phone widths');
        const handedOff = await invoke(otherTab, 'bookEditBtn');
        if (handedOff !== 'Editing chapter source' || !(await evaluate(cdp, otherTab.session, "bookChapterEditor.value.includes('updated')"))) {
            throw new Error('The next editor did not load the saved chapter: ' + handedOff);
        }
        await cdp.send('Target.closeTarget', { targetId: otherTab.targetId });
        await evaluate(cdp, reopened.session, `(async () => {
            const name = 'plainchant-prose:book-editor:' + ${JSON.stringify(bookId)};
            const deadline = Date.now() + 2000;
            while ((await navigator.locks.query()).held.some((lock) => lock.name === name)) {
                if (Date.now() >= deadline) throw new Error('Closing the owner tab did not release the browser lock');
                await new Promise((resolve) => setTimeout(resolve, 20));
            }
        })()`);
        const afterClose = await invoke(reopened, 'bookEditBtn');
        if (afterClose !== 'Editing chapter source') throw new Error('The editor could not reopen after the owner tab closed: ' + afterClose);
        console.log('  ok   book editor: exclusive tabs, native input, undo and redo, exact autosave, and lock release');

        await invoke(reopened, 'bookDoneBtn');
        await evaluate(cdp, reopened.session, `(async () => {
            const starter = await Store.loadBook(bookLibraryConnection, 'plainchant-prose-starter');
            const file = starter.files.find((entry) => entry.path === '01-the-empty-pier.md');
            await Store.applyBookChange(bookLibraryConnection, { bookId: starter.book.id,
                expectedRevision: starter.book.revision, now: Date.now(),
                putFiles: [{ ...file, text: file.text + '\\nA saved sample edit.\\n' }], removePaths: [] });
            const original = Project.pack(Project.starter());
            await Store.write(scriptDb, { put: [{ id: 'old-demo', title: 'Old demo', content: original, updatedAt: Date.now() }],
                meta: { currentScriptId: 'old-demo' } });
        })()`);
        const oldDemo = await page(cdp, appUrl, appReady);
        await evaluate(cdp, oldDemo.session, `(async () => {
            if (!isBookWorkspace() || editor.value || !getScripts()['old-demo']) {
                throw new Error('Startup showed the old HTML demo or removed its legacy record');
            }
            document.getElementById('bookHelpBtn').click();
            document.getElementById('helpLoadStarter').click();
            while (bookLibraryBusy) await new Promise((resolve) => setTimeout(resolve, 10));
            if (bookLibrarySelect.options.length !== 2 || bookLibrarySelect.value !== 'plainchant-prose-starter' ||
                !bookLibrarySource.textContent.includes('A saved sample edit.')) throw new Error('Help reset or duplicated the starter');
            bookEditBtn.click();
            while (bookLibraryBusy) await new Promise((resolve) => setTimeout(resolve, 10));
            const end = bookChapterEditor.value.length;
            bookChapterEditor.setRangeText('Saved on navigation.\\n', end, end, 'end');
            bookChapterEditor.dispatchEvent(new InputEvent('input', { inputType: 'insertText', bubbles: true }));
            document.getElementById('bookLegacyBtn').click();
            document.querySelector('#library-list .script-open').click();
            for (let attempt = 0; libraryModal.classList.contains('active') && attempt < 10; attempt++) {
                await new Promise((resolve) => setTimeout(resolve, 10));
            }
            if (isBookWorkspace() || !editor.value.includes('Studio Landing Page')) {
                throw new Error('Opening a saved legacy project did not enter the compatibility workspace');
            }
            const savedStarter = await Store.loadBook(bookLibraryConnection, 'plainchant-prose-starter');
            if (bookEditing || !savedStarter.files.find((file) => file.path === '01-the-empty-pier.md').text.includes('Saved on navigation.')) {
                throw new Error('Leaving the Books workspace did not save and release the edit');
            }
            document.getElementById('bookLibraryBtn').click();
            while (bookLibraryBusy) await new Promise((resolve) => setTimeout(resolve, 10));
            if (!isBookWorkspace()) throw new Error('The legacy File menu could not return to Books');
            const modified = Project.starter();
            modified.html = modified.html.replace('Studio Landing Page', 'Writer legacy page');
            await Store.write(scriptDb, { put: [{ id: 'old-demo', title: 'Writer legacy page',
                content: Project.pack(modified), updatedAt: Date.now() }] });
        })()`);
        const editedLegacy = await page(cdp, appUrl, appReady);
        const resumed = await evaluate(cdp, editedLegacy.session,
            `!isBookWorkspace() && getComputedStyle(bookWorkspace).display === 'none' && editor.value.includes('Writer legacy page')`);
        if (!resumed) throw new Error('Startup failed to resume an edited legacy project');
        await evaluate(cdp, editedLegacy.session, `(async () => {
            await importFiles([new File(['# A loose chapter\\n'], 'chapter.md', { type: 'text/markdown' })]);
            const id = currentScriptId;
            await whenSaved();
            editor.value += '\\nSaved before Books.\\n';
            editor.dispatchEvent(new Event('input', { bubbles: true }));
            await openBookLibrary();
            await whenSaved();
            const scripts = (await Store.loadAll(scriptDb)).scripts;
            if (!isBookWorkspace() || !Project.unpack(scripts[id].content).entries['chapter.md'].includes('Saved before Books.')) {
                throw new Error('Entering Books did not save the edited legacy Markdown file');
            }
        })()`);
        console.log('  ok   starter book: unchanged legacy demo skipped, edited legacy source resumed, and sample edits retained');
        const nativeServer = await startServer({ mockNative: true });
        try {
            const nativeUrl = 'http://127.0.0.1:' + nativeServer.address().port + '/app.html';
            const fixture = '(' + verifyFolderControls.toString() + ')';
            const desktop = await page(cdp, nativeUrl, appReady);
            await evaluate(cdp, desktop.session, fixture + '(false)');
            await evaluate(cdp, desktop.session, '(' + verifyFolderComparison.toString() + ')()');
            await cdp.send('Target.closeTarget', { targetId: desktop.targetId });
            const relaunch = await page(cdp, nativeUrl, appReady);
            await evaluate(cdp, relaunch.session, fixture + '(true)');
            await evaluate(cdp, relaunch.session, '(' + verifyFolderRelinkReview.toString() + ')()');
            await cdp.send('Target.closeTarget', { targetId: relaunch.targetId });
        } finally {
            await new Promise((resolve) => nativeServer.close(resolve));
        }
        console.log('  ok   book folders: chooser, pending recovery, release, relink, and preserved baseline through the mocked Tauri bridge');
        console.log('  ok   book folders: read-only copy comparison, exact and canonical fingerprints, safe names, and paging');
        console.log('  ok   book folders: explicit relink review, stale-byte refusal, pending state, confirmed writes, and version recovery');
        const setupServer = await startServer({ mockNative: true });
        try {
            const setupUrl = 'http://127.0.0.1:' + setupServer.address().port + '/app.html';
            const setup = await page(cdp, setupUrl, appReady);
            await evaluate(cdp, setup.session, '(' + verifyFirstFolderBaseline.toString() + ')()');
            await cdp.send('Target.closeTarget', { targetId: setup.targetId });
            const relaunched = await page(cdp, setupUrl, appReady);
            if (!(await evaluate(cdp, relaunched.session, `(async () => bookFolderLinkBtn.textContent.startsWith('Relink') &&
                bookFolderSetupBtn.hidden && bookFolderReviewBtn.hidden && !folderBridgeFixture.calls.length &&
                (await Store.loadFolderLink(bookLibraryConnection, bookLibrarySelect.value)).fingerprints.length === 3)()`))) {
                throw new Error('Established baseline did not survive restart without a folder grant');
            }
            await evaluate(cdp, relaunched.session, '(' + verifyFolderRecovery.toString() + ')()');
            await cdp.send('Target.closeTarget', { targetId: relaunched.targetId });
        } finally {
            await new Promise((resolve) => setupServer.close(resolve));
        }
        console.log('  ok   book folders: first baseline requires reviewed agreement, exact freshness, clear recovery, and an empty link');
        console.log('  ok   book folders: interrupted writes can restore a verified before image or finish after saving the agreed baseline');
        const binderPage = await page(cdp, appUrl, appReady);
        await evaluate(cdp, binderPage.session, '(' + verifyBookBinder.toString() + ')()');
        await cdp.send('Target.closeTarget', { targetId: binderPage.targetId });
        console.log('  ok   book binder: renders parts, chapters, scenes, reorders index and cross-chapter scenes, undoes identically, and follows live edits');
        const total = checks.length + persistence.length + sync.length + transfer.length + 21;
        console.log('\n' + total + '/' + total + ' passed');
    } finally {
        clearTimeout(timer);
        if (proc.exitCode === null) {
            const exited = new Promise((resolve) => proc.once('exit', resolve));
            try { await cdp.send('Browser.close'); } catch (problem) { proc.kill('SIGTERM'); }
            await exited;
        }
        await new Promise((resolve) => server.close(resolve));
        fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
}

main().catch(function (error) {
    console.error('  FAIL indexeddb: ' + error.message);
    console.error('\n0/1 passed');
    process.exitCode = 1;
});
