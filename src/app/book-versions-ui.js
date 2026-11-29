const bookVersionsBtn = document.getElementById('bookVersionsBtn');
const bookVersionsModal = document.getElementById('book-versions-modal');
const bookVersionForm = document.getElementById('bookVersionForm');
const bookVersionName = document.getElementById('bookVersionName');
const bookVersionSaveBtn = document.getElementById('bookVersionSaveBtn');
const bookVersionsStatus = document.getElementById('bookVersionsStatus');
const bookVersionsList = document.getElementById('bookVersionsList');
const bookVersionComparePane = document.getElementById('bookVersionComparePane');
const bookVersionRestorePane = document.getElementById('bookVersionRestorePane');
const bookVersionRestoreTitle = document.getElementById('bookVersionRestoreTitle');
const bookVersionRestoreDiskWarning = document.getElementById('bookVersionRestoreDiskWarning');
const bookVersionRestoreFiles = document.getElementById('bookVersionRestoreFiles');
const bookVersionRestoreCancelBtn = document.getElementById('bookVersionRestoreCancelBtn');
const bookVersionRestoreConfirmBtn = document.getElementById('bookVersionRestoreConfirmBtn');

let pendingBookVersionRestoreId = null;

function updateBookVersionsButton() {
    const active = bookSourceFiles.size > 0;
    bookVersionsBtn.hidden = !active;
    bookVersionsBtn.disabled = bookLibraryBusy || !bookLibraryConnection || !active;
    if (bookVersionSaveBtn) bookVersionSaveBtn.disabled = bookLibraryBusy || !bookLibraryConnection || !active;
}

function formatBookVersionDelta(delta) {
    if (delta > 0) return '+' + delta;
    return String(delta);
}

async function checkBookVersionDiskGuard(bookId) {
    const active = typeof activeBookFolders !== 'undefined' ? activeBookFolders.get(bookId) : null;
    if (!active) return { blocked: false, recoveryPending: false, changedDiskPaths: [] };
    const entries = await inspectBookFolder(active);
    if (active.recovery) return { blocked: true, recoveryPending: true, changedDiskPaths: [] };
    if (typeof rememberedBookFolder !== 'undefined' && rememberedBookFolder &&
        Array.isArray(rememberedBookFolder.fingerprints) && rememberedBookFolder.fingerprints.length) {
        const diskSnapshot = await ProseBookSync.snapshot(entries, window.crypto);
        const rows = FileSync.compareSnapshots(rememberedBookFolder.fingerprints, diskSnapshot);
        const changed = rows
            .filter((row) => row.nameCollision || (row.status !== 'exact-match' && row.status !== 'line-endings'))
            .map((row) => row.path);
        return { blocked: changed.length > 0, recoveryPending: false, changedDiskPaths: changed };
    }
    return { blocked: false, recoveryPending: false, changedDiskPaths: [] };
}

async function maybeTakeAutoBookVersion(db, bookId) {
    try {
        if (!db || !bookId) return;
        const snapshot = await Store.loadBook(db, bookId);
        if (!snapshot || snapshot.book.deletedAt != null) return;
        const existing = await Store.loadBookVersions(db, bookId);
        const now = Date.now();
        if (!BookVersions.due(snapshot.book, existing[0] || null, now)) return;
        await Store.createBookVersion(db, BookVersions.makeRecord(snapshot.book, newId(), now));
        const all = await Store.loadBookVersions(db, bookId);
        for (const dropId of BookVersions.prune(all, now)) {
            await Store.removeBookVersion(db, dropId);
        }
    } catch (error) {
        // Automatic version pruning or capture never blocks manuscript editing.
    }
}

function renderBookVersionDiffLines(diff) {
    const pre = document.createElement('pre');
    pre.className = 'book-version-diff';
    for (const line of diff.lines) {
        const span = document.createElement('span');
        span.className = line.type === 'add' ? 'book-diff-add'
            : line.type === 'remove' ? 'book-diff-remove' : 'book-diff-context';
        const prefix = line.type === 'add' ? '+ ' : line.type === 'remove' ? '- ' : '  ';
        span.textContent = prefix + line.text + '\n';
        pre.append(span);
    }
    if (diff.truncated) {
        const note = document.createElement('span');
        note.className = 'book-diff-context';
        note.textContent = '… (diff truncated)\n';
        pre.append(note);
    }
    return pre;
}

function renderBookVersionCompare(version, comparison) {
    bookVersionComparePane.replaceChildren();
    bookVersionRestorePane.hidden = true;
    pendingBookVersionRestoreId = null;
    bookVersionComparePane.hidden = false;

    const heading = document.createElement('h3');
    heading.textContent = 'Comparing "' + (version.name || 'Automatic snapshot') + '" (rev ' + version.revision + ') with current';
    const summary = document.createElement('p');
    summary.className = 'book-targets-note';
    summary.textContent = comparison.totalAffected === 0
        ? 'No differences between this version and the current book.'
        : comparison.totalAffected + (comparison.totalAffected === 1 ? ' affected file' : ' affected files') +
            ' (' + formatBookVersionDelta(comparison.wordDelta) + ' words).';
    bookVersionComparePane.append(heading, summary);

    for (const file of comparison.files) {
        if (file.status === 'unchanged') continue;
        const card = document.createElement('div');
        card.className = 'book-version-file';
        const title = document.createElement('h4');
        title.textContent = file.path + ' · ' + file.status;
        card.append(title);

        if (file.chapterDiff) {
            if (file.chapterDiff.titleChanged) {
                const titleNote = document.createElement('p');
                titleNote.textContent = 'Title: "' + file.chapterDiff.baseTitle + '" → "' + file.chapterDiff.targetTitle + '"';
                card.append(titleNote);
            }
            for (const scene of file.chapterDiff.scenes) {
                const sc = document.createElement('div');
                sc.className = 'book-version-scene';
                const badge = document.createElement('span');
                badge.className = 'book-version-badge';
                badge.textContent = scene.status;
                const desc = document.createElement('span');
                const num = scene.targetIndex !== null ? 'Scene ' + (scene.targetIndex + 1) : 'Scene ' + (scene.baseIndex + 1);
                const label = scene.synopsis || scene.excerpt || 'Untitled scene';
                desc.textContent = num + ': ' + label + ' (' + formatBookVersionDelta(scene.wordDelta) + ' words)';
                sc.append(badge, desc);
                if (scene.hunks) sc.append(renderBookVersionDiffLines(scene.hunks));
                card.append(sc);
            }
        } else if (file.lineDiff) {
            card.append(renderBookVersionDiffLines(file.lineDiff));
        } else {
            const bin = document.createElement('p');
            bin.textContent = 'Binary file (' + file.baseSize + ' B → ' + file.targetSize + ' B).';
            card.append(bin);
        }
        bookVersionComparePane.append(card);
    }
}

async function openBookVersionCompare(versionId) {
    const db = bookLibraryConnection;
    const bookId = bookLibrarySelect.value;
    if (!db || !bookId) return;
    try {
        if (bookEditing) await saveBookChapter();
        const [current, target] = await Promise.all([Store.loadBook(db, bookId), Store.loadBookVersion(db, versionId)]);
        if (!current || !target) {
            bookVersionsStatus.textContent = 'This version is no longer available.';
            return;
        }
        const comparison = BookVersions.compareBooks(target.files, current.files);
        renderBookVersionCompare(target.version, comparison);
    } catch (error) {
        bookVersionsStatus.textContent = error.message || 'Could not compare this version.';
    }
}

async function openBookVersionRestorePreview(versionId) {
    const db = bookLibraryConnection;
    const bookId = bookLibrarySelect.value;
    if (!db || !bookId) return;
    try {
        if (bookEditing) await saveBookChapter();
        const [current, target, diskGuard] = await Promise.all([
            Store.loadBook(db, bookId),
            Store.loadBookVersion(db, versionId),
            checkBookVersionDiskGuard(bookId)
        ]);
        if (!current || !target) {
            bookVersionsStatus.textContent = 'This version is no longer available.';
            return;
        }
        const plan = BookVersions.planRestore(current, target);
        bookVersionComparePane.hidden = true;
        bookVersionRestorePane.hidden = false;
        bookVersionRestoreFiles.replaceChildren();
        bookVersionRestoreDiskWarning.hidden = true;
        bookVersionRestoreDiskWarning.textContent = '';

        bookVersionRestoreTitle.textContent = 'Preview restore to "' +
            (target.version.name || 'Automatic snapshot') + '" (rev ' + target.version.revision + ')';

        if (!plan.ok) {
            const p = document.createElement('p');
            p.textContent = plan.message;
            bookVersionRestoreFiles.append(p);
            pendingBookVersionRestoreId = null;
            bookVersionRestoreConfirmBtn.disabled = true;
            return;
        }

        const ul = document.createElement('ul');
        for (const file of plan.affectedFiles) {
            const li = document.createElement('li');
            let detail = file.path + ' · ' + file.status;
            if (file.chapterDiff) {
                const changedScenes = file.chapterDiff.scenes.filter((s) => s.status !== 'unchanged').length;
                detail += ' (' + changedScenes + (changedScenes === 1 ? ' scene changed, ' : ' scenes changed, ') +
                    formatBookVersionDelta(file.chapterDiff.wordDelta) + ' words)';
            }
            li.textContent = detail;
            ul.append(li);
        }
        bookVersionRestoreFiles.append(ul);

        if (diskGuard.blocked) {
            bookVersionRestoreDiskWarning.hidden = false;
            bookVersionRestoreDiskWarning.textContent = diskGuard.recoveryPending
                ? 'Restore blocked: folder recovery is pending. Resolve recovery before restoring.'
                : 'Restore blocked: newer disk changes detected in linked folder (' +
                    diskGuard.changedDiskPaths.join(', ') + '). Review relink or check folder before restoring.';
            pendingBookVersionRestoreId = null;
            bookVersionRestoreConfirmBtn.disabled = true;
            return;
        }

        pendingBookVersionRestoreId = versionId;
        bookVersionRestoreConfirmBtn.disabled = false;
    } catch (error) {
        bookVersionsStatus.textContent = error.message || 'Could not preview restore.';
    }
}

async function confirmBookVersionRestore() {
    const versionId = pendingBookVersionRestoreId;
    const bookId = bookLibrarySelect.value;
    if (!versionId || !bookId) return;

    await runBookLibraryAction('Restoring version…', async (db) => {
        if (bookEditing) await finishBookEditing();
        const release = await claimBookEditLock(bookId);
        try {
            const [intents, diskGuard] = await Promise.all([
                Store.loadBookIntents(db, bookId),
                checkBookVersionDiskGuard(bookId)
            ]);
            if (intents.length) throw new Error('Resolve pending book operations before restoring a version.');
            if (diskGuard.blocked) {
                throw new Error(diskGuard.recoveryPending
                    ? 'Folder recovery is pending. Resolve recovery before restoring.'
                    : 'Newer disk changes detected (' + diskGuard.changedDiskPaths.join(', ') + '). Restore stopped.');
            }
            const [current, target] = await Promise.all([
                Store.loadBook(db, bookId),
                Store.loadBookVersion(db, versionId)
            ]);
            if (!current || !target) throw new Error('The version or book is no longer available.');
            const plan = BookVersions.planRestore(current, target);
            if (!plan.ok) throw new Error(plan.message);

            const now = Math.max(Date.now(), current.book.updatedAt);
            const safetyLabel = 'Before restore (' + (target.version.name || 'rev ' + target.version.revision) + ')';
            await Store.createBookVersion(db, BookVersions.makeRecord(current.book, newId(), now, { name: safetyLabel }));

            const intent = {
                id: newId(),
                bookId: bookId,
                kind: 'version-restore',
                state: 'prepared',
                baseRevision: current.book.revision,
                createdAt: now,
                changes: plan.changes
            };
            await Store.prepareIntent(db, intent);
            await Store.applyIntent(db, intent.id, now);
            await Store.resolveIntent(db, intent.id, 'finalize', now);

            const restored = await Store.loadBook(db, bookId);
            resetBookBinderHistory();
            const preferred = restored.files.some((f) => f.path === bookSourceSelect.value) ? bookSourceSelect.value : null;
            showBookSnapshot(restored, preferred, !preferred);
            if (typeof recordBookDailyProgress === 'function') await recordBookDailyProgress();
            pendingBookVersionRestoreId = null;
            bookVersionRestorePane.hidden = true;
            await renderBookVersionsList();
            bookVersionsStatus.textContent = 'Version restored. Safety snapshot saved as "' + safetyLabel + '".';
            return 'Version restored locally';
        } finally {
            await release();
        }
    });
}

async function renderBookVersionsList() {
    bookVersionsList.replaceChildren();
    const db = bookLibraryConnection;
    const bookId = bookLibrarySelect.value;
    if (!db || !bookId) {
        const p = document.createElement('p');
        p.className = 'empty-msg';
        p.textContent = 'Versions require IndexedDB storage.';
        bookVersionsList.append(p);
        return;
    }
    const list = await Store.loadBookVersions(db, bookId);
    if (!list.length) {
        const empty = document.createElement('p');
        empty.className = 'empty-msg';
        empty.textContent = 'No versions saved yet. Keep a snapshot above or edit to record automatic versions.';
        bookVersionsList.append(empty);
        return;
    }
    const now = Date.now();
    for (const v of list) {
        const row = document.createElement('div');
        row.className = 'script-item';
        const info = document.createElement('div');
        const strong = document.createElement('strong');
        strong.textContent = v.name || Library.relativeTime(v.takenAt, now);
        const span = document.createElement('span');
        span.textContent = (v.name ? Library.relativeTime(v.takenAt, now) + ' · ' : '') + 'Revision ' + v.revision;
        info.append(strong, span);

        const actions = document.createElement('div');
        actions.className = 'script-actions';

        const label = v.name || ('Revision ' + v.revision);

        const compareBtn = document.createElement('button');
        compareBtn.type = 'button';
        compareBtn.className = 'mini book-version-compare-btn';
        compareBtn.textContent = 'Compare';
        compareBtn.setAttribute('aria-label', 'Compare ' + label);
        compareBtn.addEventListener('click', () => openBookVersionCompare(v.id));

        const previewBtn = document.createElement('button');
        previewBtn.type = 'button';
        previewBtn.className = 'mini book-version-restore-btn';
        previewBtn.textContent = 'Preview restore\u2026';
        previewBtn.setAttribute('aria-label', 'Preview restore for ' + label);
        previewBtn.addEventListener('click', () => openBookVersionRestorePreview(v.id));

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'mini danger-mini';
        delBtn.textContent = 'Delete';
        delBtn.setAttribute('aria-label', 'Delete ' + label);
        delBtn.addEventListener('click', async () => {
            await Store.removeBookVersion(db, v.id);
            await renderBookVersionsList();
            bookVersionsStatus.textContent = 'Version deleted.';
        });

        actions.append(compareBtn, previewBtn, delBtn);
        row.append(info, actions);
        bookVersionsList.append(row);
    }
}

async function createManualBookVersion(rawName) {
    const bookId = bookLibrarySelect.value;
    if (!bookId) return;
    await runBookLibraryAction('Saving snapshot…', async (db) => {
        if (bookEditing) await saveBookChapter();
        const snapshot = await Store.loadBook(db, bookId);
        if (!snapshot || snapshot.book.deletedAt != null) throw new Error('This book is not available.');
        const now = Date.now();
        const name = String(rawName || '').trim() || 'Manual snapshot';
        await Store.createBookVersion(db, BookVersions.makeRecord(snapshot.book, newId(), now, { name }));
        bookVersionName.value = '';
        await renderBookVersionsList();
        bookVersionsStatus.textContent = 'Snapshot "' + name + '" saved.';
        return 'Snapshot saved';
    });
}

bookVersionsBtn.addEventListener('click', async () => {
    bookVersionsStatus.textContent = '';
    bookVersionComparePane.hidden = true;
    bookVersionRestorePane.hidden = true;
    pendingBookVersionRestoreId = null;
    await renderBookVersionsList();
    openModal(bookVersionsModal, { focus: '#bookVersionName' });
});
bookVersionForm.addEventListener('submit', (event) => {
    event.preventDefault();
    createManualBookVersion(bookVersionName.value);
});
bookVersionRestoreCancelBtn.addEventListener('click', () => {
    pendingBookVersionRestoreId = null;
    bookVersionRestorePane.hidden = true;
});
bookVersionRestoreConfirmBtn.addEventListener('click', confirmBookVersionRestore);
