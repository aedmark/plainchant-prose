/* Browser coordination for Prose folder synchronization (P1-06, D-022). Native access arrives in P1-07. */
(function (root, factory) {
    root.ProseBookSync = factory(root, root.FileSync, root.Store);
})(typeof self !== 'undefined' ? self : this, function (root, FileSync, Store) {
    'use strict';

    function problem(code, message) {
        const error = new Error(message);
        error.code = code;
        return error;
    }

    function bytesOf(value) {
        if (value instanceof Uint8Array) return Promise.resolve(value);
        if (value instanceof ArrayBuffer) return Promise.resolve(new Uint8Array(value));
        if (value && typeof value.arrayBuffer === 'function') {
            return value.arrayBuffer().then(function (buffer) { return new Uint8Array(buffer); });
        }
        throw problem('sync-bytes-invalid', 'A folder entry does not contain readable bytes.');
    }

    function textBytes(value) { return new TextEncoder().encode(String(value == null ? '' : value)); }

    function hashBytes(bytes, cryptoApi) {
        if (!cryptoApi || !cryptoApi.subtle) return Promise.reject(problem('sync-crypto-unavailable',
            'SHA-256 is unavailable in this application context.'));
        return cryptoApi.subtle.digest('SHA-256', bytes).then(function (digest) {
            return 'sha256:' + Array.from(new Uint8Array(digest)).map(function (byte) {
                return byte.toString(16).padStart(2, '0');
            }).join('');
        });
    }

    function fingerprint(entry, cryptoApi) {
        if (!entry || !FileSync.validPath(entry.path) || !['text', 'binary'].includes(entry.kind)) {
            return Promise.reject(problem('sync-entry-invalid', 'A folder snapshot entry is invalid.'));
        }
        // P1-07 native scans hash bytes inside the confined Rust boundary. Reusing those validated marks avoids
        // reading every file into the webview merely to discover whether it changed.
        if (FileSync.validateEntry(entry) && entry.text === undefined && entry.bytes === undefined && !entry.blob) {
            return Promise.resolve(Object.freeze({ path: entry.path, kind: entry.kind,
                exact: entry.exact, canonical: entry.canonical }));
        }
        const exactBytes = entry.kind === 'text' ? textBytes(entry.text) : bytesOf(entry.bytes || entry.blob);
        return Promise.resolve(exactBytes).then(function (bytes) {
            const canonical = entry.kind === 'text' ? textBytes(FileSync.canonicalText(entry.text)) : bytes;
            return Promise.all([hashBytes(bytes, cryptoApi), hashBytes(canonical, cryptoApi)]);
        }).then(function (hashes) {
            return Object.freeze({ path: entry.path, kind: entry.kind, exact: hashes[0], canonical: hashes[1] });
        });
    }

    async function snapshot(entries, cryptoApi) {
        const list = Array.isArray(entries) ? entries : [];
        if (list.length > 10000) throw problem('sync-too-many-files', 'A book folder contains more than 10,000 files.');
        const items = [];
        const seen = new Set();
        // Bound concurrent byte allocations for large research files.
        for (let offset = 0; offset < list.length; offset += 2) {
            const batch = await Promise.all(list.slice(offset, offset + 2).map((entry) => fingerprint(entry, cryptoApi)));
            for (const item of batch) {
                if (seen.has(item.path)) throw problem('sync-path-duplicate', 'A folder snapshot repeats a path.');
                seen.add(item.path);
                items.push(item);
            }
        }
        return Object.freeze(items.sort((a, b) => a.path.localeCompare(b.path)));
    }

    function localEntries(files) {
        return (files || []).map(function (file) {
            return file.kind === 'text'
                ? { path: file.path, kind: 'text', text: file.text }
                : { path: file.path, kind: 'binary', blob: file.blob };
        });
    }

    async function compareSavedBook(db, bookId, diskEntries) {
        const saved = await Store.loadBook(db, bookId);
        if (!saved || saved.book.deletedAt != null) throw problem('book-missing', 'The saved working copy is unavailable.');
        const workingCopy = await snapshot(localEntries(saved.files), root.crypto);
        return Object.freeze({ revision: saved.book.revision, rows: FileSync.compareSnapshots(workingCopy, diskEntries) });
    }

    function dataByPath(entries) {
        const map = new Map();
        (entries || []).forEach(function (entry) { map.set(entry.path, entry); });
        return map;
    }

    function roleFor(path) {
        if (path === 'book.txt') return 'index';
        if (path.startsWith('research/')) return 'research';
        return 'chapter';
    }

    function storedFile(bookId, entry, cryptoApi) {
        if (entry.kind === 'text') return { bookId: bookId, path: entry.path, role: roleFor(entry.path),
            kind: 'text', text: entry.text };
        return fingerprint(entry, cryptoApi).then(function (mark) {
            const blob = entry.blob || new Blob([entry.bytes]);
            return { bookId: bookId, path: entry.path, role: 'research', kind: 'binary', blob: blob,
                fingerprint: mark.exact };
        });
    }

    function createRegistry() {
        const owners = new Map();
        return Object.freeze({
            claim: function (authorityId, bookId) {
                if (typeof authorityId !== 'string' || !authorityId) throw problem('folder-authority-missing',
                    'The native folder grant has no session identity.');
                const owner = owners.get(authorityId);
                if (owner && owner !== bookId) return Object.freeze({ ok: false, code: 'folder-already-linked', bookId: owner });
                owners.set(authorityId, bookId);
                return Object.freeze({ ok: true, code: 'folder-claimed' });
            },
            release: function (authorityId, bookId) {
                if (owners.get(authorityId) === bookId) owners.delete(authorityId);
            }
        });
    }

    const sharedRegistry = createRegistry();

    function create(options) {
        const settings = options || {};
        const db = settings.db;
        const bookId = settings.bookId;
        const adapter = settings.adapter;
        const cryptoApi = settings.crypto || root.crypto;
        const registry = settings.registry || sharedRegistry;
        const now = settings.now || Date.now;
        const makeId = settings.makeId || function () {
            return 'sync-' + now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
        };
        const hasEditorPending = settings.hasEditorPending || function () { return false; };
        let link = settings.link || null;
        let status = 'closed';
        let lastPlan = null;
        let claimed = false;
        let reviewed = null;
        let reviewedSetup = null;
        let reviewedRecovery = null;

        async function readReviewState() {
            requireBoundary();
            const [book, savedLink, diskEntries, intents] = await Promise.all([
                Store.loadBook(db, bookId), Store.loadFolderLink(db, bookId), adapter.scan(), Store.loadBookIntents(db, bookId)
            ]);
            if (!book || book.book.deletedAt != null) throw problem('book-missing', 'The saved working copy is unavailable.');
            const recovery = hasFolderRecovery(diskEntries);
            if (!recovery && !diskEntries.some((entry) => entry.path === 'book.txt' && entry.kind === 'text')) {
                throw problem('folder-index-missing', 'Choose a folder containing book.txt.');
            }
            if (!diskEntries.every(FileSync.validateEntry)) {
                throw problem('sync-entry-invalid', 'The folder scan contains an invalid fingerprint descriptor.');
            }
            const [localSnapshot, diskSnapshot] = await Promise.all([
                snapshot(localEntries(book.files), cryptoApi), snapshot(diskEntries, cryptoApi)
            ]);
            const editorPending = hasEditorPending() || intents.length > 0 ||
                root.localStorage.getItem(root.BookRecovery.key(bookId)) !== null;
            return { book, diskEntries, localSnapshot, diskSnapshot, baseline: savedLink?.fingerprints || [], recovery, editorPending };
        }

        function hasFolderRecovery(entries) {
            return entries.warnings?.some((warning) => warning.code === 'folder-recovery-pending') || false;
        }

        function reviewIsCurrent(previous, current) {
            return !current.editorPending && previous.recovery === current.recovery &&
                previous.revision === current.book.book.revision &&
                FileSync.sameSnapshot(previous.baseline, current.baseline) &&
                FileSync.sameSnapshot(previous.localSnapshot, current.localSnapshot) &&
                FileSync.sameSnapshot(previous.diskSnapshot, current.diskSnapshot);
        }

        function reviewedCopies(current) {
            return { baseline: current.baseline, localSnapshot: current.localSnapshot, diskSnapshot: current.diskSnapshot,
                revision: current.book.book.revision, recovery: current.recovery, editorPending: current.editorPending };
        }

        async function readRecoveryState() {
            const [current, entries] = await Promise.all([readReviewState(), adapter.reviewRecovery()]);
            const disk = dataByPath(current.diskSnapshot);
            if (!current.recovery || !entries.length ||
                entries.some((entry) => (disk.get(entry.path)?.exact || null) !== entry.currentExact)) {
                throw problem('folder-recovery-stale', 'The folder recovery state changed.');
            }
            const baseline = dataByPath(current.baseline);
            const finish = !current.editorPending && entries.every((entry) =>
                entry.currentExact === entry.afterExact || entry.currentExact === entry.beforeExact) &&
                FileSync.compareSnapshots(current.localSnapshot, current.diskSnapshot).every((row) =>
                    !row.nameCollision && (row.status === 'exact-match' || row.status === 'line-endings'));
            const restore = !current.editorPending && entries.every((entry) => entry.beforeExact &&
                baseline.get(entry.path)?.exact === entry.beforeExact && (entry.currentExact === entry.beforeExact ||
                    (entry.currentExact === entry.afterExact && entry.backupMatches)));
            return { current, entries, finish, restore };
        }

        async function reviewRecovery() {
            reviewedRecovery = null;
            const { current, entries, finish, restore } = await readRecoveryState();
            reviewedRecovery = { ...reviewedCopies(current), entries };
            return { finish, restore, pending: current.editorPending, entries: entries.map((entry) => ({
                path: entry.path, state: entry.currentExact === entry.beforeExact ? 'before'
                    : entry.currentExact === entry.afterExact ? 'after' : 'changed'
            })) };
        }

        async function resolveRecovery(mode) {
            const previous = reviewedRecovery;
            reviewedRecovery = null;
            if (!claimed || !previous || previous.editorPending || !['restore', 'finish'].includes(mode)) {
                throw problem('folder-recovery-stale', 'Review the pending folder operations again.');
            }
            const { current, entries, finish, restore } = await readRecoveryState();
            if (!reviewIsCurrent(previous, current) || JSON.stringify(entries) !== JSON.stringify(previous.entries)) {
                throw problem('folder-recovery-stale', 'A reviewed file or recovery record changed.');
            }
            if (mode === 'finish' && finish) {
                if (current.baseline.length) await saveLink(current.diskSnapshot);
                else link = await Store.establishFolderBaseline(db, linkRecord(current.diskSnapshot), previous.revision);
            } else if (mode !== 'restore' || !restore) {
                throw problem('folder-recovery-blocked', 'The recovered files do not meet the required checks.');
            }
            await adapter.resolveRecovery(entries, mode === 'restore');
        }

        async function reviewSetup() {
            reviewedSetup = null;
            const current = await readReviewState();
            if (current.baseline.length) throw problem('folder-review-stale', 'This book already has a sync baseline.');
            const rows = FileSync.compareSnapshots(current.localSnapshot, current.diskSnapshot);
            const matches = rows.every((row) => !row.nameCollision && ['exact-match', 'line-endings'].includes(row.status));
            reviewedSetup = { ...reviewedCopies(current), matches };
            return Object.freeze({ revision: reviewedSetup.revision, rows, matches,
                recovery: current.recovery, pending: current.editorPending });
        }

        async function establishBaseline() {
            const previous = reviewedSetup;
            reviewedSetup = null;
            if (!claimed || !previous?.matches || previous.editorPending || previous.recovery) {
                throw problem('folder-review-incomplete', 'Review matching copies and resolve recovery before saving the baseline.');
            }
            const current = await readReviewState();
            if (!reviewIsCurrent(previous, current)) {
                throw problem('folder-review-stale', 'The book or folder changed. Open a fresh setup review.');
            }
            link = await Store.establishFolderBaseline(db, linkRecord(current.diskSnapshot), previous.revision);
            return link;
        }

        async function reviewRelink() {
            reviewed = null;
            const current = await readReviewState();
            if (!current.baseline.length) throw problem('folder-baseline-missing', 'This book has no saved sync baseline.');
            const rows = FileSync.reviewRelink(current.baseline, current.localSnapshot, current.diskSnapshot);
            reviewed = { ...reviewedCopies(current), rows };
            return Object.freeze({ revision: current.book.book.revision, rows, recovery: current.recovery,
                editorPending: current.editorPending });
        }

        async function approvedRelink(approval) {
            const previous = reviewed;
            reviewed = null;
            if (!claimed || !previous || approval?.baseline !== true || !(approval.choices instanceof Map) ||
                previous.recovery || previous.editorPending || approval.choices.size !== previous.rows.length ||
                previous.rows.some((row) => {
                    const selected = approval.choices.get(row.path);
                    return !row.choice || !selected || (selected !== row.choice && selected !== row.alternate);
                })) {
                throw problem('folder-review-incomplete', 'Approve the baseline and resolve every difference before applying.');
            }
            const current = await readReviewState();
            if (!reviewIsCurrent(previous, current)) {
                throw problem('folder-review-stale', 'The book or folder changed. Open a fresh relink review.');
            }
            const disk = dataByPath(current.diskSnapshot);
            const actions = previous.rows.map((row) => ({ type: approval.choices.get(row.path), path: row.path,
                expectedExact: disk.get(row.path)?.exact || null })).filter((action) => action.type !== 'accept');
            return { ...current, state: { plan: { actions }, status: 'ready' } };
        }

        function publicState() {
            return Object.freeze({ status: status, bookId: bookId, linked: Boolean(link), plan: lastPlan });
        }

        function requireBoundary() {
            if (!db || !bookId || !adapter || typeof adapter.scan !== 'function' ||
                typeof adapter.read !== 'function' || typeof adapter.writeAtomic !== 'function') {
                throw problem('sync-boundary-invalid', 'The folder synchronization boundary is incomplete.');
            }
            if (!adapter.authorityId) throw problem('folder-authority-missing',
                'A native dialog grant is required for this folder session.');
        }

        function inspectDetails() {
            requireBoundary();
            if (hasEditorPending()) {
                status = 'editor-pending';
                return Promise.resolve({ state: publicState(), book: null, diskEntries: [],
                    localSnapshot: [], diskSnapshot: [] });
            }
            return Promise.all([Store.loadBook(db, bookId), adapter.scan()]).then(function (values) {
                const local = values[0];
                const diskEntries = values[1];
                if (!local) throw problem('book-missing', 'The working copy does not exist.');
                return Promise.all([snapshot(localEntries(local.files), cryptoApi), snapshot(diskEntries, cryptoApi)])
                    .then(function (marks) {
                        const baseline = link && link.fingerprints && link.fingerprints.every(FileSync.validateEntry)
                            ? link.fingerprints : [];
                        lastPlan = FileSync.plan({ baseline: baseline, local: marks[0], disk: marks[1],
                            explicitDeletes: settings.explicitDeletes ? settings.explicitDeletes() : [] });
                        status = lastPlan.status;
                        return { state: publicState(), book: local, diskEntries: diskEntries,
                            localSnapshot: marks[0], diskSnapshot: marks[1] };
                    });
            });
        }

        function preflight(action) {
            let current = null;
            return adapter.read(action.path).then(function (entry) {
                current = entry;
                return entry ? fingerprint(entry, cryptoApi) : null;
            }).then(function (observed) {
                const check = FileSync.preflight(action.expectedExact, observed);
                if (!check.ok) throw problem(check.code, 'The folder changed before Prose could write ' + action.path + '.');
                return current;
            });
        }

        function writeAction(action, localData, verifyWrite) {
            return preflight(action).then(function (previous) {
                const file = localData.get(action.path);
                if (!file) throw problem('sync-local-file-missing', 'The working-copy file disappeared before synchronization.');
                const payload = file.kind === 'text'
                    ? { path: file.path, kind: 'text', text: FileSync.diskText(file.text,
                        previous && previous.kind === 'text' ? previous.text : '') }
                    : { path: file.path, kind: 'binary', blob: file.blob };
                if (!verifyWrite) return adapter.writeAtomic(action.path, payload, action.expectedExact);
                return fingerprint(payload, cryptoApi).then(async function (mark) {
                    const receipt = await adapter.writeAtomic(action.path, payload, action.expectedExact);
                    return { mark, receipt };
                });
            });
        }

        function linkRecord(fingerprints) {
            return { bookId: bookId, displayName: String(adapter.displayName || 'Linked book folder').slice(0, 1000),
                platform: String(adapter.platform || 'desktop').slice(0, 100), fingerprints: fingerprints };
        }

        async function saveLink(fingerprints) {
            const nextLink = linkRecord(fingerprints);
            await Store.putFolderLink(db, nextLink);
            link = nextLink;
        }

        function inspect() {
            return inspectDetails().then(function (result) { return result.state; });
        }

        async function applySync(details) {
            const result = await details;
            if (!result.state.plan || result.state.plan.blocked || result.state.status === 'editor-pending') return result.state;
            const writes = result.state.plan.actions.filter((action) => action.type === 'write');
            const loads = result.state.plan.actions.filter((action) => action.type === 'load');
            const removePaths = result.state.plan.actions.filter((action) => action.type === 'remove-local').map((action) => action.path);
            const localData = dataByPath(localEntries(result.book.files));
            const diskData = dataByPath(result.diskEntries);
            const reviewedApply = Boolean(result.baseline);
            const expectedDisk = dataByPath(result.diskSnapshot);
            const expectedLocal = dataByPath(result.localSnapshot);
            const pendingOperations = [];
            try {
                // Native commands also repeat exact preflights inside the selected-root boundary.
                for (const action of writes) await preflight(action);
                const files = [];
                for (const action of loads) {
                    const scanned = diskData.get(action.path);
                    const entry = scanned && (scanned.text !== undefined || scanned.bytes !== undefined || scanned.blob)
                        ? scanned : await adapter.read(action.path, action.expectedExact);
                    const mark = entry && await fingerprint(entry, cryptoApi);
                    if (!FileSync.preflight(action.expectedExact, mark).ok) {
                        throw problem('folder-changed-before-read', 'The folder changed before Prose could load a file.');
                    }
                    files.push(await storedFile(bookId, entry, cryptoApi));
                    expectedLocal.set(action.path, mark);
                }
                if (reviewedApply) {
                    const verified = await adapter.scan();
                    if (hasFolderRecovery(verified) ||
                        !FileSync.sameSnapshot(result.diskSnapshot, await snapshot(verified, cryptoApi))) {
                        throw problem('folder-review-stale', 'The folder changed while Prose checked the review.');
                    }
                }
                const revision = result.book.book.revision;
                const updatedAt = Math.max(now(), result.book.book.updatedAt);
                const updatesLocal = files.length > 0 || removePaths.length > 0;
                if (updatesLocal) {
                    const next = dataByPath(result.book.files);
                    const removesChapter = removePaths.some((path) => next.get(path)?.role === 'chapter');
                    for (const path of removePaths) {
                        next.delete(path);
                        expectedLocal.delete(path);
                    }
                    for (const file of files) next.set(file.path, { ...file, revision: revision + 1, updatedAt });
                    const valid = root.StoreSchema.validateSnapshot(result.book.book, Array.from(next.values()));
                    if (!valid.ok) throw problem(valid.code, valid.message);
                    if (removesChapter) {
                        const removed = new Set(removePaths);
                        if (root.BookIndex.read(next.get('book.txt').text).chapterEntries.some((entry) => removed.has(entry.path))) {
                            throw problem('book-index-references-removed-file', 'The book index still lists a deleted chapter.');
                        }
                    }
                    if (result.book.files.some((file) => file.role === 'chapter') &&
                        !Array.from(next.values()).some((file) => file.role === 'chapter')) {
                        throw problem('book-last-chapter', 'The last durable chapter cannot be removed.');
                    }
                    await Store.createBookVersion(db, { id: makeId(), bookId, takenAt: now(), revision });
                }
                status = 'syncing';
                for (const action of writes) {
                    const written = await writeAction(action, localData, reviewedApply);
                    const receipt = reviewedApply ? written.receipt : written;
                    if (reviewedApply) expectedDisk.set(action.path, written.mark);
                    if (typeof receipt?.operationId === 'string') pendingOperations.push(receipt.operationId);
                    if (Array.isArray(receipt?.operationIds)) {
                        pendingOperations.push(...receipt.operationIds.filter((id) => typeof id === 'string'));
                    }
                }
                if (updatesLocal) {
                    await Store.applyBookChange(db, { bookId, expectedRevision: revision,
                        now: updatedAt, putFiles: files, removePaths });
                }
                const [finalBook, finalEntries] = await Promise.all([Store.loadBook(db, bookId), adapter.scan()]);
                if (!finalBook) throw problem('book-missing', 'The saved working copy is unavailable.');
                const [finalLocal, finalDisk] = await Promise.all([
                    snapshot(localEntries(finalBook.files), cryptoApi), snapshot(finalEntries, cryptoApi)
                ]);
                const unexpected = reviewedApply && (finalBook.book.deletedAt != null ||
                    finalBook.book.revision !== revision + Number(updatesLocal) ||
                    (hasFolderRecovery(finalEntries) && !pendingOperations.length) ||
                    !FileSync.sameSnapshot(Array.from(expectedLocal.values()), finalLocal) ||
                    !FileSync.sameSnapshot(Array.from(expectedDisk.values()), finalDisk));
                const settled = FileSync.plan({ baseline: finalDisk, local: finalLocal, disk: finalDisk });
                if (unexpected || settled.status !== 'synchronized') {
                    throw problem('folder-changed-after-sync', 'The folder changed before synchronization could record its final snapshot.');
                }
                await saveLink(finalDisk);
                if (pendingOperations.length && typeof adapter.finalize === 'function') await adapter.finalize(pendingOperations);
                status = 'synchronized';
                return publicState();
            } catch (error) {
                status = ['folder-changed-before-read', 'folder-changed-before-write', 'folder-changed-after-sync'].includes(error?.code)
                    ? 'paused' : 'sync-failed';
                throw error;
            }
        }

        function open() {
            requireBoundary();
            const claim = registry.claim(adapter.authorityId, bookId);
            if (!claim.ok) return Promise.reject(problem(claim.code, 'This folder already belongs to another open book.'));
            claimed = true;
            status = link ? 'linked' : 'unlinked';
            return Promise.resolve(publicState());
        }

        function unlink() {
            if (claimed) registry.release(adapter.authorityId, bookId);
            claimed = false;
            link = null;
            reviewed = reviewedSetup = reviewedRecovery = null;
            status = 'unlinked';
            return publicState();
        }

        return Object.freeze({ open: open, inspect: inspect, sync: () => applySync(inspectDetails()),
            reviewSetup, establishBaseline, reviewRelink, applyRelink: (approval) => applySync(approvedRelink(approval)),
            reviewRecovery, resolveRecovery, state: publicState, unlink: unlink });
    }

    return Object.freeze({ fingerprint: fingerprint, snapshot: snapshot, createRegistry: createRegistry, create: create,
        compareSavedBook: compareSavedBook });
});
