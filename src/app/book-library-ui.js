const bookWorkspace = document.getElementById('book-workspace');
const bookDocumentTitle = document.getElementById('bookDocumentTitle');
const bookLibrarySelect = document.getElementById('bookLibrarySelect');
const bookSourceSelect = document.getElementById('bookSourceSelect');
const bookLibrarySource = document.getElementById('bookLibrarySource');
const bookLibraryStatus = document.getElementById('bookLibraryStatus');
const bookImportBtn = document.getElementById('bookImportBtn');
const bookImportInput = document.getElementById('bookImportInput');

// Leave room for local and central ZIP headers, encoded paths, and compression overhead.
const MAX_BOOK_ZIP_BYTES = BookArchive.LIMITS.total + 64 * 1024 * 1024;
const STARTER_BOOK_ID = 'plainchant-prose-starter';
const STARTER_BOOK_TITLE = 'The Lantern at Low Tide';
const STARTER_BOOK_SOURCE = {
    'book.txt': 'Title: The Lantern at Low Tide\nAuthor: Plainchant Prose\nLanguage: en\n\n' +
        'Part: The Harbour\n01-the-empty-pier.md\n02-the-lantern.md\n',
    '01-the-empty-pier.md': '# The Empty Pier\n\n' +
        'By dawn, the tide had left a silver line around every piling. Mara walked to the end of the pier ' +
        'and waited for the ferry bell. From the harbour came only the sound of water draining through the stones.\n\n' +
        '* * *\n= Mara finds a message where the ferry should be.\n\n' +
        'An envelope lay beneath the bench, weighted with a shell. Its paper was dry. Inside someone had written ' +
        'two words in a narrow, familiar hand.\n\n> Wait here.\n\n' +
        'Mara turned the envelope over. Her brother had been dead for *three winters*.\n\n' +
        '[[Mara keeps the shell. Bring it back later.]]\n',
    '02-the-lantern.md': '# The Lantern\n\n' +
        'Across the flats, a lantern swung where there had never been a path. Mara put the letter in her coat ' +
        'and stepped down from the pier. The mud was cold enough to feel through her boots.\n\n' +
        'The lantern stopped. In the stillness she heard the ferry bell at last, **once**, from under the water.\n'
};
let bookLibraryConnection = null;
let bookLibraryBusy = false;
let bookSourceFiles = new Map();

async function openBookLibraryStorage() {
    if (bookLibraryConnection) return bookLibraryConnection;
    const opened = await Store.openBooks(window.indexedDB, {
        onVersionChange() {
            bookLibraryConnection = null;
            updateBookLibraryControls();
        }
    });
    if (opened.status === 'recovery-required') {
        opened.db.close();
        throw new Error('The book library needs storage recovery before it can open.');
    }
    if (!opened.writable) throw new Error(opened.message || 'Book storage is unavailable.');
    bookLibraryConnection = opened.db;
    return bookLibraryConnection;
}

function showBookSource() {
    const file = bookSourceFiles.get(bookSourceSelect.value);
    if (file?.role === 'chapter') {
        const firstLine = file.text.split('\n', 1)[0].replace(/\r$/, '');
        bookDocumentTitle.textContent = Prose.parseChapter(firstLine, file.path).title?.text || file.path;
    } else {
        bookDocumentTitle.textContent = file ? 'Book index' : 'Books';
    }
    showBookChapter(file);
    bookLibrarySource.textContent = file ? file.text : '';
    updateBookPreview();
    if (typeof refreshBookHandoffStatus === 'function') refreshBookHandoffStatus();
    if (typeof refreshBookWordCounts === 'function') refreshBookWordCounts();
}

function showBookSnapshot(snapshot, selectedPath, firstChapter = false) {
    bookSourceFiles = new Map();
    bookSourceSelect.replaceChildren();
    if (!snapshot || snapshot.book.deletedAt != null) {
        showBookSource();
        return;
    }
    bookSourceFiles = new Map(snapshot.files.filter((file) => file.kind === 'text' && file.role !== 'research')
        .map((file) => [file.path, file]));
    const index = bookSourceFiles.get('book.txt');
    if (index) {
        bookSourceSelect.add(new Option(index.path, index.path));
        const ordered = new Set();
        for (const entry of BookIndex.read(index.text).chapterEntries) {
            if (entry.valid && entry.indexed && bookSourceFiles.has(entry.path)) ordered.add(entry.path);
        }
        if (firstChapter && !selectedPath) selectedPath = ordered.values().next().value;
        for (const path of ordered) bookSourceSelect.add(new Option(path, path));
        const unlisted = document.createElement('optgroup');
        unlisted.label = 'Other chapter files';
        for (const path of bookSourceFiles.keys()) {
            if (path !== index.path && !ordered.has(path)) unlisted.append(new Option(path, path));
        }
        if (unlisted.childElementCount) bookSourceSelect.append(unlisted);
    }
    if (bookSourceFiles.has(selectedPath)) bookSourceSelect.value = selectedPath;
    showBookSource();
    renderBookBinder();
}

async function loadBookLibrarySelection(db, firstChapter = false) {
    resetBookBinderHistory();
    const id = bookLibrarySelect.value;
    const snapshot = id ? await Store.loadBook(db, id) : null;
    showBookSnapshot(snapshot, null, firstChapter);
    await showBookFolder(db, snapshot && snapshot.book.deletedAt == null ? id : null);
    if (typeof loadBookTargets === 'function') await loadBookTargets(db, snapshot && snapshot.book.deletedAt == null ? id : null);
    if (id && (!snapshot || snapshot.book.deletedAt != null)) {
        bookLibrarySelect.selectedOptions[0]?.remove();
        return 'This book is no longer available.';
    }
    return snapshot ? 'Select a chapter to edit.' : 'Import a book ZIP to get started.';
}

async function ensureStarterBook(db) {
    const existing = await Store.loadBook(db, STARTER_BOOK_ID);
    if (existing) return existing.book;
    const now = Date.now();
    const book = { id: STARTER_BOOK_ID, title: STARTER_BOOK_TITLE, revision: 0, createdAt: now, updatedAt: now };
    const files = Object.entries(STARTER_BOOK_SOURCE).map(([path, text]) => ({
        bookId: book.id, path, text, role: path === 'book.txt' ? 'index' : 'chapter', kind: 'text', revision: 0, updatedAt: now
    }));
    try {
        await Store.createBook(db, { book, files });
        return book;
    } catch (error) {
        if (error.code !== 'storage-conflict') throw error;
        const created = await Store.loadBook(db, book.id);
        if (!created) throw error;
        return created.book;
    }
}

async function refreshBookLibrary(db, route) {
    const records = await Store.loadBooks(db);
    let selectedId;
    if (route === 'starter' || (route === 'first-launch' && records.length === 0)) {
        const starter = await ensureStarterBook(db);
        if (starter.deletedAt != null) throw new Error('The starter book is in the deleted books store.');
        if (!records.some((book) => book.id === starter.id)) records.push(starter);
        selectedId = starter.id;
    }
    const books = records.filter((book) => book.deletedAt == null)
        .sort((a, b) => b.updatedAt - a.updatedAt || a.title.localeCompare(b.title));
    const options = document.createDocumentFragment();
    for (const book of books) options.append(new Option(book.title || 'Untitled book', book.id));
    bookLibrarySelect.replaceChildren(options);
    if (selectedId) bookLibrarySelect.value = selectedId;
    return loadBookLibrarySelection(db, Boolean(route));
}

async function runBookLibraryAction(message, action) {
    if (bookLibraryBusy) return false;
    bookLibraryBusy = true;
    setBookLibraryStatus(message);
    updateBookLibraryControls();
    try {
        const db = await openBookLibraryStorage();
        setBookLibraryStatus(await action(db));
        return true;
    } catch (error) {
        setBookLibraryStatus(error.message || 'The book library could not complete this action.');
        return false;
    } finally {
        bookLibraryBusy = false;
        updateBookLibraryControls();
    }
}

function setBookLibraryStatus(message) {
    if (bookLibraryStatus.textContent !== message) bookLibraryStatus.textContent = message;
}

function updateBookLibraryControls() {
    bookImportBtn.disabled = bookLibraryBusy || !bookLibraryConnection || Boolean(bookEditing);
    bookLibrarySelect.disabled = bookLibraryBusy || Boolean(bookEditing) || !bookLibrarySelect.options.length;
    bookSourceSelect.disabled = bookLibraryBusy || !bookSourceSelect.options.length;
    updateBookEditorControls();
    updateBookFolderControls();
    updateBookBinderHistoryControls();
    if (typeof updateBookHandoffButton === 'function') updateBookHandoffButton();
    if (typeof updateBookTargetsButton === 'function') updateBookTargetsButton();
    if (typeof updateBookVersionsButton === 'function') updateBookVersionsButton();
    if (typeof updateBookExportButton === 'function') updateBookExportButton();
}

async function importBookZip(db, file) {
    if (file.size > MAX_BOOK_ZIP_BYTES) throw new Error('The book ZIP exceeds 320 MiB.');
    const entries = await BookArchive.read(await file.arrayBuffer());
    const index = entries.find((entry) => entry.role === 'index');
    const title = (BookIndex.read(index.text).metadata.title?.value || file.name.replace(/\.zip$/i, '') || 'Untitled book')
        .slice(0, 1000);
    const bookId = newId();
    const now = Date.now();
    const files = [];
    for (const entry of entries) {
        const record = { bookId, path: entry.path, role: entry.role, kind: entry.kind, revision: 0, updatedAt: now };
        if (entry.kind === 'text') record.text = entry.text;
        else {
            record.blob = new Blob([entry.bytes]);
            record.fingerprint = (await ProseBookSync.fingerprint(entry, window.crypto)).exact;
        }
        files.push(record);
    }
    const snapshot = await Store.createBook(db, { book: { id: bookId, title, revision: 0,
        createdAt: now, updatedAt: now }, files });
    bookLibrarySelect.add(new Option(title, bookId), 0);
    bookLibrarySelect.value = bookId;
    showBookSnapshot(snapshot);
    await showBookFolder(db, bookId);
    if (typeof loadBookTargets === 'function') await loadBookTargets(db, bookId);
    return 'Book imported. Select a chapter to edit.';
}

function isBookWorkspace() {
    return true;
}

async function openBookLibrary(route) {
    document.body.dataset.workspace = 'books';
    if (bookEditing && !route) return true;
    const opened = await runBookLibraryAction('Opening books…', async (db) => {
        if (bookEditing) await finishBookEditing();
        return refreshBookLibrary(db, route);
    });
    if (opened) (bookEditBtn.hidden ? bookImportBtn : bookEditBtn).focus();
    return opened;
}

bookImportBtn.addEventListener('click', () => bookImportInput.click());
bookImportInput.addEventListener('change', () => {
    const file = bookImportInput.files[0];
    bookImportInput.value = '';
    if (file) runBookLibraryAction('Importing book…', (db) => importBookZip(db, file));
});
bookLibrarySelect.addEventListener('change', () => {
    showBookSnapshot(null);
    runBookLibraryAction('Opening saved source…', loadBookLibrarySelection);
});
bookSourceSelect.addEventListener('change', () => {
    showBookSource();
    updateBookLibraryControls();
    renderBookBinder();
});
