const bookFolderControls = document.getElementById('bookFolderControls');
const bookFolderStatus = document.getElementById('bookFolderStatus');
const bookFolderRecovery = document.getElementById('bookFolderRecovery');
const bookFolderLinkBtn = document.getElementById('bookFolderLinkBtn');
const bookFolderCheckBtn = document.getElementById('bookFolderCheckBtn');
const bookFolderCompareBtn = document.getElementById('bookFolderCompareBtn');
const bookFolderSetupBtn = document.getElementById('bookFolderSetupBtn');
const bookFolderReviewBtn = document.getElementById('bookFolderReviewBtn');
const bookFolderRecoverBtn = document.getElementById('bookFolderRecoverBtn');
const bookFolderReleaseBtn = document.getElementById('bookFolderReleaseBtn');
const activeBookFolders = new Map();
let bookFolderId = null;
let rememberedBookFolder = null;
let bookFolderMessage = '';

function updateBookFolderControls() {
    bookFolderControls.hidden = !bookFolderId;
    if (!bookFolderId) return;
    const active = activeBookFolders.get(bookFolderId);
    const status = active ? active.adapter.displayName + ' is selected for this session.'
        : rememberedBookFolder ? 'Relink to select a folder again for ' + rememberedBookFolder.displayName + '.'
        : 'Choose the folder containing this book’s book.txt.';
    const message = bookFolderMessage || status;
    if (bookFolderStatus.textContent !== message) bookFolderStatus.textContent = message;
    bookFolderRecovery.hidden = !active?.recovery;
    bookFolderLinkBtn.hidden = Boolean(active);
    bookFolderLinkBtn.textContent = rememberedBookFolder ? 'Relink…' : 'Link folder…';
    bookFolderCheckBtn.hidden = bookFolderCompareBtn.hidden = bookFolderReleaseBtn.hidden = !active;
    bookFolderReviewBtn.hidden = !active || !rememberedBookFolder?.fingerprints.length;
    bookFolderSetupBtn.hidden = !active || Boolean(rememberedBookFolder?.fingerprints.length);
    bookFolderRecoverBtn.hidden = !active?.recovery;
    for (const button of [bookFolderLinkBtn, bookFolderCheckBtn, bookFolderCompareBtn, bookFolderSetupBtn,
        bookFolderReviewBtn, bookFolderRecoverBtn, bookFolderReleaseBtn]) {
        button.disabled = bookLibraryBusy || !bookLibraryConnection;
    }
}

async function showBookFolder(db, bookId) {
    bookFolderId = ProseNativeFolders.available() ? bookId : null;
    rememberedBookFolder = null;
    bookFolderMessage = '';
    if (bookFolderId) {
        try { rememberedBookFolder = await Store.loadFolderLink(db, bookFolderId); }
        catch (error) { bookFolderMessage = 'The remembered folder could not be loaded.'; }
    }
    updateBookFolderControls();
}

async function inspectBookFolder(active) {
    const entries = await active.adapter.scan();
    active.recovery = entries.warnings.some((warning) => warning.code === 'folder-recovery-pending');
    if (!active.recovery && !entries.some((entry) => entry.path === 'book.txt' && entry.kind === 'text')) {
        const error = new Error('Choose a folder containing book.txt.');
        error.code = 'folder-index-missing';
        throw error;
    }
    return entries;
}

async function releaseBookFolder(bookId) {
    const active = activeBookFolders.get(bookId);
    if (!active) return;
    try { await active.adapter.release(); }
    catch (error) { if (error?.code !== 'folder-authority-invalid') throw error; }
    activeBookFolders.delete(bookId);
}

async function selectBookFolder(bookId) {
    const adapter = await ProseNativeFolders.select(bookId);
    if (!adapter) return;
    const active = { adapter, recovery: false };
    activeBookFolders.set(bookId, active);
    try {
        await inspectBookFolder(active);
        rememberedBookFolder = await Store.rememberFolderSelection(bookLibraryConnection, bookId,
            adapter.displayName.slice(0, 1000), adapter.platform.slice(0, 100));
    } catch (error) {
        await releaseBookFolder(bookId);
        throw error;
    }
}

async function checkBookFolder(bookId) {
    try { return await inspectBookFolder(activeBookFolders.get(bookId)); }
    catch (error) {
        await releaseBookFolder(bookId);
        throw error;
    }
}

async function compareBookFolder(bookId) {
    const entries = await checkBookFolder(bookId);
    const active = activeBookFolders.get(bookId);
    let comparison;
    try { comparison = await ProseBookSync.compareSavedBook(bookLibraryConnection, bookId, entries); }
    catch (error) {
        if (error?.code === 'sync-crypto-unavailable') throw error;
        throw Object.assign(new Error('The folder comparison is unavailable.'), { code: 'folder-compare-failed' });
    }
    const editorState = bookEditing?.session.state();
    return { ...comparison, name: active.adapter.displayName, recovery: active.recovery,
        pending: Boolean(editorState && (editorState.dirtyPaths.length || editorState.revision > comparison.revision)) };
}

function bookFolderSyncSession(bookId) {
    return ProseBookSync.create({ db: bookLibraryConnection, bookId, adapter: activeBookFolders.get(bookId).adapter,
        hasEditorPending: () => Boolean(bookEditing) });
}

async function withBookFolderLock(bookId, session, action) {
    const release = await claimBookEditLock(bookId);
    try {
        await session.open();
        return await action();
    } catch (error) {
        await inspectBookFolder(activeBookFolders.get(bookId)).catch(() => {});
        throw error;
    } finally {
        session.unlink();
        await release();
    }
}

async function runBookFolderAction(progress, action, failureMessage) {
    if (bookLibraryBusy || !bookFolderId || !bookLibraryConnection) return;
    bookLibraryBusy = true;
    bookFolderMessage = progress;
    updateBookLibraryControls();
    try {
        const result = await action(bookFolderId);
        bookFolderMessage = '';
        return result;
    } catch (error) {
        if (error?.code === 'folder-index-missing') bookFolderMessage = 'Choose a folder containing book.txt.';
        else if (error?.code === 'folder-missing') bookFolderMessage = 'The linked folder could not be found on disk.';
        else if (error?.code === 'folder-disk-full') bookFolderMessage = 'The disk is full. No changes were written; free space and retry.';
        else if (error?.code === 'folder-already-linked') bookFolderMessage = 'That folder is already open. Release the existing access to select it again.';
        else if (error?.code === 'sync-crypto-unavailable') bookFolderMessage = 'Checking copies requires SHA-256 support in this window.';
        else if (error?.code === 'folder-compare-failed') bookFolderMessage = 'The saved working copy and folder could not be compared.';
        else if (error?.code === 'book-last-chapter') bookFolderMessage = 'Keep at least one chapter in the working copy.';
        else if (error?.code === 'book-index-references-removed-file') {
            bookFolderMessage = 'The book index still lists a deleted chapter. Review the index change before accepting the deletion.';
        }
        else if (['folder-review-stale', 'folder-recovery-stale', 'folder-changed-before-write', 'folder-changed-before-read',
            'folder-changed-after-sync', 'book-revision-conflict'].includes(error?.code)) {
            bookFolderMessage = 'The book or folder changed. Check recovery status and open a fresh review.';
            try { rememberedBookFolder = await Store.loadFolderLink(bookLibraryConnection, bookFolderId); }
            catch (storageError) { /* Keep the original refusal visible when the metadata cannot be refreshed. */ }
        } else if (failureMessage) bookFolderMessage = failureMessage;
        else if (activeBookFolders.has(bookFolderId)) bookFolderMessage = 'Folder access could not be released. Try Release access again.';
        else bookFolderMessage = 'Prose could not open or check the folder. Select it again to retry.';
    } finally {
        bookLibraryBusy = false;
        updateBookLibraryControls();
    }
}

bookFolderLinkBtn.addEventListener('click', async () => {
    await runBookFolderAction('Choosing a folder…', selectBookFolder);
    if (!bookFolderCheckBtn.hidden) bookFolderCheckBtn.focus();
});

const recoveryDialog = document.getElementById('book-folder-recovery');
const recoveryFiles = document.getElementById('bookFolderRecoveryFiles');
const recoveryRestore = document.getElementById('bookFolderRecoveryRestore');
const recoveryFinish = document.getElementById('bookFolderRecoveryFinish');
let bookRecoverySession = null;

bookFolderRecoverBtn.addEventListener('click', async () => {
    const review = await runBookFolderAction('Checking the recovery records…', async (bookId) => {
        const session = bookFolderSyncSession(bookId);
        return { ...await session.reviewRecovery(), session, name: activeBookFolders.get(bookId).adapter.displayName };
    }, 'Prose could not verify the recovery records. Keep the recovery folder for manual review.');
    if (!review) return;
    bookRecoverySession = review.session;
    document.getElementById('bookFolderRecoveryScope').textContent = review.name + ' has ' + review.entries.length +
        (review.entries.length === 1 ? ' recovery record.' : ' recovery records.');
    document.getElementById('bookFolderRecoveryChoices').textContent = review.pending
        ? 'Finish editing or resolve working-copy recovery first.'
        : review.finish || review.restore
            ? 'Finish sync with matching copies, or restore backed-up files that match the saved baseline.'
            : 'The saved baseline or live files do not match the recovery records. Keep the recovery folder for manual review.';
    const labels = { before: 'Matches the before image', after: 'Matches the recorded write', changed: 'Changed since the write' };
    const rows = document.createDocumentFragment();
    for (const entry of review.entries) {
        const item = document.createElement('li');
        item.textContent = entry.path + ' · ' + labels[entry.state];
        rows.append(item);
    }
    recoveryFiles.replaceChildren(rows);
    recoveryRestore.disabled = !review.restore;
    recoveryFinish.disabled = !review.finish;
    bookFolderRecoverBtn.focus();
    openModal(recoveryDialog, { onClose() { bookRecoverySession = null; recoveryFiles.replaceChildren(); } });
});

async function resolveBookFolderRecovery(mode) {
    const session = bookRecoverySession;
    if (!session) return;
    closeModal(recoveryDialog);
    const finished = await runBookFolderAction('Verifying folder recovery…', (bookId) =>
        withBookFolderLock(bookId, session, async () => {
            await session.resolveRecovery(mode);
            await inspectBookFolder(activeBookFolders.get(bookId));
            rememberedBookFolder = await Store.loadFolderLink(bookLibraryConnection, bookId);
            return true;
        }), 'Folder recovery could not finish. Check the folder and review the remaining records.');
    if (finished) {
        bookFolderMessage = mode === 'restore' ? 'The folder files were restored from the saved baseline.'
            : 'Folder recovery is complete. The copies are synchronized.';
        updateBookFolderControls();
        bookFolderCheckBtn.focus();
    }
}

recoveryRestore.addEventListener('click', () => resolveBookFolderRecovery('restore'));
recoveryFinish.addEventListener('click', () => resolveBookFolderRecovery('finish'));
bookFolderCheckBtn.addEventListener('click', async () => {
    await runBookFolderAction('Checking the folder…', checkBookFolder);
    if (!bookFolderLinkBtn.hidden) bookFolderLinkBtn.focus();
});
bookFolderReleaseBtn.addEventListener('click', async () => {
    await runBookFolderAction('Releasing folder access…', releaseBookFolder);
    if (!bookFolderLinkBtn.hidden) bookFolderLinkBtn.focus();
});

window.addEventListener('pagehide', (event) => {
    if (event.persisted) return;
    for (const bookId of activeBookFolders.keys()) releaseBookFolder(bookId).catch(() => {});
});

const bookFolderComparison = document.getElementById('book-folder-comparison');
const bookFolderCompareRows = document.getElementById('bookFolderCompareRows');
const bookFolderCompareStatus = document.getElementById('bookFolderCompareStatus');
const bookFolderDifferencesOnly = document.getElementById('bookFolderDifferencesOnly');
const bookFolderComparePages = document.getElementById('bookFolderComparePages');
const bookFolderComparePrev = document.getElementById('bookFolderComparePrev');
const bookFolderCompareNext = document.getElementById('bookFolderCompareNext');
const bookFolderSetupActions = document.getElementById('bookFolderSetupActions');
const bookFolderSetupStatus = document.getElementById('bookFolderSetupStatus');
const bookFolderSetupSave = document.getElementById('bookFolderSetupSave');
const FOLDER_COMPARE_PAGE_SIZE = 100;
const folderComparisonLabels = {
    'exact-match': 'Exact match', 'line-endings': 'Line endings only', different: 'Different content',
    'working-copy-only': 'Working copy only', 'folder-only': 'Folder only'
};
let bookFolderComparisonRows = [];
let bookFolderComparisonDifferences = [];
let bookFolderComparisonPage = 0;
let baselineSetupSession = null;

function renderBookFolderComparisonPage() {
    const rows = bookFolderDifferencesOnly.checked ? bookFolderComparisonDifferences : bookFolderComparisonRows;
    const start = bookFolderComparisonPage * FOLDER_COMPARE_PAGE_SIZE;
    const end = Math.min(start + FOLDER_COMPARE_PAGE_SIZE, rows.length);
    const fragment = document.createDocumentFragment();
    for (const entry of rows.slice(start, end)) {
        const row = document.createElement('tr');
        const name = document.createElement('th');
        name.scope = 'row';
        name.textContent = entry.path;
        const result = document.createElement('td');
        result.textContent = folderComparisonLabels[entry.status] + (entry.nameCollision ? ' · Filename collision' : '');
        row.append(name, result);
        fragment.append(row);
    }
    bookFolderCompareRows.replaceChildren(fragment);
    document.getElementById('bookFolderCompareTable').hidden = !rows.length;
    bookFolderComparePages.hidden = rows.length <= FOLDER_COMPARE_PAGE_SIZE;
    bookFolderComparePrev.disabled = start === 0;
    bookFolderCompareNext.disabled = end === rows.length;
    bookFolderCompareStatus.textContent = rows.length
        ? 'Showing files ' + (start + 1) + '–' + end + ' of ' + rows.length + '.'
        : 'All managed files match.';
}

function showBookFolderComparison(comparison, opener) {
    baselineSetupSession = comparison.session || null;
    bookFolderComparisonRows = comparison.rows;
    bookFolderComparisonDifferences = comparison.rows.filter((row) => row.status !== 'exact-match' || row.nameCollision);
    bookFolderComparisonPage = 0;
    bookFolderDifferencesOnly.checked = true;
    document.getElementById('bookFolderCompareTitle').textContent = baselineSetupSession
        ? 'Set up folder sync' : 'Compare folder and working copy';
    document.getElementById('bookFolderCompareScope').textContent = 'Saved working copy revision ' + comparison.revision +
        ' compared with ' + comparison.name + '.';
    const pending = document.getElementById('bookFolderComparePending');
    pending.hidden = !comparison.pending;
    pending.textContent = baselineSetupSession ? 'Finish editing or resolve working-copy recovery before saving the baseline.'
        : 'The editor has changes outside this saved revision.';
    document.getElementById('bookFolderCompareRecovery').hidden = !comparison.recovery;
    bookFolderSetupActions.hidden = bookFolderSetupStatus.hidden = !baselineSetupSession;
    bookFolderSetupSave.disabled = !comparison.matches || comparison.recovery || comparison.pending;
    bookFolderSetupStatus.textContent = comparison.matches
        ? 'The copies agree. Save their fingerprints as the first sync baseline.'
        : 'Both copies must have the same managed files and contents. Newline-only differences are allowed.';
    renderBookFolderComparisonPage();
    opener.focus();
    openModal(bookFolderComparison, { onClose: () => {
        baselineSetupSession = null;
        bookFolderComparisonRows = bookFolderComparisonDifferences = [];
        bookFolderCompareRows.replaceChildren();
    } });
}

bookFolderCompareBtn.addEventListener('click', async () => {
    const comparison = await runBookFolderAction('Comparing copies…', compareBookFolder);
    if (comparison) showBookFolderComparison(comparison, bookFolderCompareBtn);
});

bookFolderSetupBtn.addEventListener('click', async () => {
    const comparison = await runBookFolderAction('Checking copies for the first sync…', async (bookId) => {
        const session = bookFolderSyncSession(bookId);
        const result = await session.reviewSetup();
        const active = activeBookFolders.get(bookId);
        active.recovery = result.recovery;
        return { ...result, session, name: active.adapter.displayName };
    }, 'Prose could not check the copies for the first sync.');
    if (comparison) showBookFolderComparison(comparison, bookFolderSetupBtn);
});

bookFolderSetupSave.addEventListener('click', async () => {
    const session = baselineSetupSession;
    closeModal(bookFolderComparison);
    const saved = await runBookFolderAction('Verifying and saving the first sync baseline…', (bookId) =>
        withBookFolderLock(bookId, session, () => session.establishBaseline()),
    'The baseline could not be saved. Check folder access, recovery, and open editors before trying again.');
    if (saved) {
        rememberedBookFolder = saved;
        bookFolderMessage = 'The first sync baseline is saved.';
        updateBookFolderControls();
        bookFolderReviewBtn.focus();
    }
});

bookFolderDifferencesOnly.addEventListener('change', () => {
    bookFolderComparisonPage = 0;
    renderBookFolderComparisonPage();
});
bookFolderComparePrev.addEventListener('click', () => {
    bookFolderComparisonPage--;
    renderBookFolderComparisonPage();
});
bookFolderCompareNext.addEventListener('click', () => {
    bookFolderComparisonPage++;
    renderBookFolderComparisonPage();
});

const bookFolderReview = document.getElementById('book-folder-review');
const bookFolderReviewRows = document.getElementById('bookFolderReviewRows');
const bookFolderReviewApproval = document.getElementById('bookFolderReviewApproval');
const bookFolderReviewApply = document.getElementById('bookFolderReviewApply');
const bookFolderReviewStatus = document.getElementById('bookFolderReviewStatus');
const bookFolderReviewPrev = document.getElementById('bookFolderReviewPrev');
const bookFolderReviewNext = document.getElementById('bookFolderReviewNext');
const bookFolderReviewExport = document.getElementById('bookFolderReviewExport');
const bookFolderReviewExportStatus = document.getElementById('bookFolderReviewExportStatus');
const FOLDER_REVIEW_PAGE_SIZE = 25;
const folderReviewLabels = {
    unchanged: 'Unchanged', missing: 'Missing', added: 'Added', 'line-endings': 'Line endings only', changed: 'Changed'
};
const relinkBlockerLabels = {
    'filename-collision': 'Filename collision',
    'possible-rename': 'Possible rename',
    'file-representation': 'File format or location needs review'
};
let relinkReview = null;

function updateRelinkApply() {
    const unresolved = relinkReview.rows.length - relinkReview.choices.size;
    const start = relinkReview.page * FOLDER_REVIEW_PAGE_SIZE;
    const end = Math.min(start + FOLDER_REVIEW_PAGE_SIZE, relinkReview.rows.length);
    bookFolderReviewStatus.textContent = relinkReview.rows.length
        ? 'Files ' + (start + 1) + '–' + end + ' of ' + relinkReview.rows.length + '. Unresolved: ' + unresolved + '.'
        : 'Both copies match the saved baseline.';
    bookFolderReviewApply.disabled = !bookFolderReviewApproval.checked || unresolved !== 0 ||
        relinkReview.recovery || relinkReview.editorPending;
}

function renderRelinkPage() {
    const start = relinkReview.page * FOLDER_REVIEW_PAGE_SIZE;
    const end = Math.min(start + FOLDER_REVIEW_PAGE_SIZE, relinkReview.rows.length);
    const fragment = document.createDocumentFragment();
    for (const row of relinkReview.rows.slice(start, end)) {
        const tr = document.createElement('tr');
        const name = document.createElement('th');
        name.scope = 'row';
        name.textContent = row.path;
        tr.append(name);
        for (const value of [folderReviewLabels[row.workingCopy], folderReviewLabels[row.folder]]) {
            const cell = document.createElement('td');
            cell.textContent = value;
            tr.append(cell);
        }
        const cell = document.createElement('td');
        if (row.blocker) {
            cell.textContent = relinkBlockerLabels[row.blocker];
        } else {
            const selection = document.createElement('select');
            selection.setAttribute('aria-label', 'Choice for ' + row.path);
            const label = row.choice === 'write' ? 'Write working copy to folder'
                : row.choice === 'load' ? 'Use folder copy' : 'Accept current state';
            selection.add(new Option('Leave unresolved', ''));
            selection.add(new Option(label, row.choice));
            if (row.alternate) selection.add(new Option('Accept folder deletion and keep a prior version', row.alternate));
            selection.value = relinkReview.choices.get(row.path) || '';
            selection.addEventListener('change', () => {
                if (selection.value) relinkReview.choices.set(row.path, selection.value);
                else relinkReview.choices.delete(row.path);
                updateRelinkApply();
            });
            cell.append(selection);
        }
        tr.append(cell);
        fragment.append(tr);
    }
    bookFolderReviewRows.replaceChildren(fragment);
    document.getElementById('bookFolderReviewTable').hidden = !relinkReview.rows.length;
    document.getElementById('bookFolderReviewPages').hidden = relinkReview.rows.length <= FOLDER_REVIEW_PAGE_SIZE;
    bookFolderReviewPrev.disabled = start === 0;
    bookFolderReviewNext.disabled = end === relinkReview.rows.length;
    updateRelinkApply();
}

bookFolderReviewBtn.addEventListener('click', async () => {
    const review = await runBookFolderAction('Reading the saved baseline and folder…', async (bookId) => {
        const active = activeBookFolders.get(bookId);
        const session = bookFolderSyncSession(bookId);
        const result = await session.reviewRelink();
        active.recovery = result.recovery;
        return { ...result, session, name: active.adapter.displayName };
    }, 'Prose could not prepare the relink review. Check folder access and try again.');
    if (!review) return;
    relinkReview = { ...review, page: 0, choices: new Map() };
    document.getElementById('bookFolderReviewScope').textContent = review.name +
        ' and working copy revision ' + review.revision + ' compared with the saved baseline.';
    document.getElementById('bookFolderReviewPending').hidden = !review.editorPending;
    document.getElementById('bookFolderReviewRecovery').hidden = !review.recovery;
    bookFolderReviewApproval.checked = false;
    bookFolderReviewExportStatus.textContent = '';
    bookFolderReviewExport.disabled = false;
    renderRelinkPage();
    bookFolderReviewBtn.focus();
    openModal(bookFolderReview, { onClose() { relinkReview = null; bookFolderReviewRows.replaceChildren(); } });
});

bookFolderReviewApproval.addEventListener('change', updateRelinkApply);
bookFolderReviewPrev.addEventListener('click', () => { relinkReview.page--; renderRelinkPage(); });
bookFolderReviewNext.addEventListener('click', () => { relinkReview.page++; renderRelinkPage(); });
bookFolderReviewExport.addEventListener('click', async () => {
    const review = relinkReview;
    bookFolderReviewExport.disabled = true;
    bookFolderReviewExportStatus.textContent = 'Preparing the saved working copy…';
    try {
        const saved = await Store.loadBook(bookLibraryConnection, bookFolderId);
        if (!saved || saved.book.deletedAt != null || saved.book.revision !== review.revision) {
            throw new Error('The saved working copy changed. Open a fresh relink review.');
        }
        const bytes = await BookArchive.build(saved.files);
        if (relinkReview !== review) return;
        const exported = await ProseNativeFolders.saveWorkingCopy(slugifyTitle(saved.book.title) + '.zip', bytes);
        if (relinkReview === review) bookFolderReviewExportStatus.textContent = exported ? 'Saved the working copy ZIP.' : '';
    } catch (error) {
        if (relinkReview === review) bookFolderReviewExportStatus.textContent = typeof error === 'string' ? error
            : error.message || 'Prose could not save the working copy ZIP.';
    } finally {
        if (relinkReview === review) bookFolderReviewExport.disabled = false;
    }
});
bookFolderReviewApply.addEventListener('click', async () => {
    const review = relinkReview;
    const approval = { baseline: bookFolderReviewApproval.checked, choices: new Map(review.choices) };
    closeModal(bookFolderReview);
    const synced = await runBookFolderAction('Checking and applying the reviewed changes…', (bookId) =>
        withBookFolderLock(bookId, review.session, async () => {
            const path = bookSourceSelect.value;
            await review.session.applyRelink(approval);
            showBookSnapshot(await Store.loadBook(bookLibraryConnection, bookId), path);
            rememberedBookFolder = await Store.loadFolderLink(bookLibraryConnection, bookId);
            return true;
        }), 'The review could not be applied. Check folder access, recovery, and open editors before trying again.');
    if (synced) {
        bookFolderMessage = 'Reviewed folder and working copy are synchronized.';
        updateBookFolderControls();
    }
});
