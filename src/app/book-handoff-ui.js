const bookHandoffBtn = document.getElementById('bookHandoffBtn');
const bookHandoffStatus = document.getElementById('bookHandoffStatus');
const bookHandoffModal = document.getElementById('book-handoff-modal');
const bookHandoffDiagnostics = document.getElementById('bookHandoffDiagnostics');
const bookHandoffHistory = document.getElementById('bookHandoffHistory');
const bookHandoffExportBtn = document.getElementById('bookHandoffExportBtn');
const bookHandoffMessage = document.getElementById('bookHandoffMessage');

let lastBookHandoffExport = null;

async function computeBookHandoffFingerprint(fileMap) {
    const index = BookIndex.read(typeof fileMap['book.txt'] === 'string' ? fileMap['book.txt'] : '');
    const parts = ['book.txt\0' + (fileMap['book.txt'] || '')];
    const seen = new Set();
    index.chapterEntries.forEach((entry) => {
        if (!entry.valid || !entry.indexed || seen.has(entry.path)) return;
        seen.add(entry.path);
        if (typeof fileMap[entry.path] === 'string') {
            parts.push(entry.path + '\0' + fileMap[entry.path]);
        }
    });
    const bytes = new TextEncoder().encode(parts.join('\n\0'));
    const digest = await window.crypto.subtle.digest('SHA-256', bytes);
    const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    return 'sha256:' + hex;
}

function updateBookHandoffButton() {
    bookHandoffBtn.hidden = !bookSourceFiles.size;
    bookHandoffBtn.disabled = bookLibraryBusy || !bookLibraryConnection || !bookSourceFiles.size;
}

async function refreshBookHandoffStatus() {
    updateBookHandoffButton();
    const bookId = bookLibrarySelect.value;
    if (!bookLibraryConnection || !bookId || !bookSourceFiles.size) {
        bookHandoffStatus.hidden = true;
        bookHandoffStatus.textContent = '';
        bookHandoffStatus.classList.remove('book-handoff-stale');
        return;
    }
    try {
        const all = await Store.loadHandoffs(bookLibraryConnection);
        const mine = all.filter((item) => item.bookId === bookId).sort((a, b) => b.createdAt - a.createdAt);
        if (!mine.length) {
            bookHandoffStatus.hidden = true;
            bookHandoffStatus.textContent = '';
            bookHandoffStatus.classList.remove('book-handoff-stale');
            return;
        }
        const latest = mine[0];
        const currentFp = await computeBookHandoffFingerprint(bookBinderFileMap());
        const stale = latest.fingerprint !== currentFp;
        bookHandoffStatus.hidden = false;
        bookHandoffStatus.classList.toggle('book-handoff-stale', stale);
        bookHandoffStatus.textContent = stale
            ? 'Sent EPUB is stale: edited since ' + latest.fileName
            : 'Sent to Scribe: ' + latest.fileName + ' (current)';
    } catch (error) {
        bookHandoffStatus.hidden = true;
    }
}

async function renderBookHandoffModal() {
    bookHandoffDiagnostics.replaceChildren();
    bookHandoffHistory.replaceChildren();
    bookHandoffMessage.textContent = '';

    const map = bookBinderFileMap();
    const parsed = Prose.parseBook(map);
    const blocking = parsed.diagnostics.filter((d) => d.exportBlocking);
    if (blocking.length) {
        const p = document.createElement('p');
        p.className = 'book-handoff-stale';
        p.textContent = 'Export blocked by ' + blocking.length + (blocking.length === 1 ? ' problem:' : ' problems:');
        const ul = document.createElement('ul');
        for (const diag of blocking.slice(0, 8)) {
            const li = document.createElement('li');
            li.textContent = diag.path + ': ' + diag.code;
            ul.append(li);
        }
        bookHandoffDiagnostics.append(p, ul);
        bookHandoffExportBtn.disabled = true;
    } else if (!parsed.chapters.length) {
        const p = document.createElement('p');
        p.className = 'book-handoff-stale';
        p.textContent = 'Export blocked: book has no ordered chapters.';
        bookHandoffDiagnostics.append(p);
        bookHandoffExportBtn.disabled = true;
    } else {
        const p = document.createElement('p');
        p.textContent = 'Ready to export ' + parsed.chapters.length +
            (parsed.chapters.length === 1 ? ' chapter' : ' chapters') + ' as EPUB 3.3.';
        bookHandoffDiagnostics.append(p);
        bookHandoffExportBtn.disabled = bookLibraryBusy || !bookLibraryConnection;
    }

    const bookId = bookLibrarySelect.value;
    if (bookLibraryConnection && bookId) {
        const all = await Store.loadHandoffs(bookLibraryConnection);
        const mine = all.filter((item) => item.bookId === bookId).sort((a, b) => b.createdAt - a.createdAt);
        if (!mine.length) {
            const p = document.createElement('p');
            p.textContent = 'No Scribe handoff recorded yet for this book.';
            bookHandoffHistory.append(p);
        } else {
            const latest = mine[0];
            const currentFp = await computeBookHandoffFingerprint(map);
            const stale = latest.fingerprint !== currentFp;
            const p = document.createElement('p');
            p.className = stale ? 'book-handoff-stale' : '';
            p.textContent = (stale ? 'Stale handoff: ' : 'Current handoff: ') + latest.fileName +
                ' (' + new Date(latest.createdAt).toLocaleString() + ', rev ' + latest.sourceRevision + ').';
            bookHandoffHistory.append(p);
        }
    }
}

function downloadHandoffBytes(fileName, bytes) {
    lastBookHandoffExport = { fileName, bytes };
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/epub+zip' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function exportBookForScribe() {
    await runBookLibraryAction('Building EPUB 3.3 for Scribe…', async (db) => {
        if (bookEditing) await saveBookChapter();
        const bookId = bookLibrarySelect.value;
        const snapshot = await Store.loadBook(db, bookId);
        if (!snapshot) throw new Error('The current book could not be loaded.');
        const map = {};
        for (const f of snapshot.files) {
            if (f.kind === 'text' && f.role !== 'research') map[f.path] = f.text;
        }
        const built = await EpubHandoff.build(map);
        if (!built.ok) {
            await renderBookHandoffModal();
            throw new Error('Fix the export-blocking problems before sending to Scribe.');
        }
        const fingerprint = await computeBookHandoffFingerprint(map);
        downloadHandoffBytes(built.fileName, built.bytes);
        await Store.addHandoff(db, {
            id: newId(),
            bookId: bookId,
            createdAt: Date.now(),
            sourceRevision: snapshot.book.revision,
            fileName: built.fileName,
            fingerprint: fingerprint,
            scribeCommit: built.scribeCommit
        });
        await renderBookHandoffModal();
        await refreshBookHandoffStatus();
        bookHandoffMessage.textContent = 'Exported ' + built.fileName + '. Plainchant Scribe owns the exported file.';
        return 'Sent ' + built.fileName + ' to Scribe';
    });
}

bookHandoffBtn.addEventListener('click', async () => {
    await renderBookHandoffModal();
    openModal(bookHandoffModal, { focus: '#bookHandoffExportBtn' });
});
bookHandoffExportBtn.addEventListener('click', exportBookForScribe);
