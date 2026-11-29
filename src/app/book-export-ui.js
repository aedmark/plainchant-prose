const bookExportBtn = document.getElementById('bookExportBtn');
const bookExportModal = document.getElementById('book-export-modal');
const bookExportDiagnostics = document.getElementById('bookExportDiagnostics');
const bookExportIncludeNotes = document.getElementById('bookExportIncludeNotes');
const bookExportIncludeSynopses = document.getElementById('bookExportIncludeSynopses');
const bookExportIncludeBoneyards = document.getElementById('bookExportIncludeBoneyards');
const bookExportMarkdownBtn = document.getElementById('bookExportMarkdownBtn');
const bookExportDocxBtn = document.getElementById('bookExportDocxBtn');
const bookExportMessage = document.getElementById('bookExportMessage');

let lastBookMarkdownExport = null;
let lastBookDocxExport = null;

function updateBookExportButton() {
    const active = bookSourceFiles.size > 0;
    bookExportBtn.hidden = !active;
    bookExportBtn.disabled = bookLibraryBusy || !bookLibraryConnection || !active;
}

function renderBookExportModal() {
    bookExportDiagnostics.replaceChildren();
    bookExportMessage.textContent = '';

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
        bookExportDiagnostics.append(p, ul);
        bookExportMarkdownBtn.disabled = true;
        bookExportDocxBtn.disabled = true;
    } else if (!parsed.chapters.length) {
        const p = document.createElement('p');
        p.className = 'book-handoff-stale';
        p.textContent = 'Export blocked: book has no ordered chapters.';
        bookExportDiagnostics.append(p);
        bookExportMarkdownBtn.disabled = true;
        bookExportDocxBtn.disabled = true;
    } else {
        const p = document.createElement('p');
        p.textContent = 'Ready to export ' + parsed.chapters.length +
            (parsed.chapters.length === 1 ? ' chapter.' : ' chapters.');
        bookExportDiagnostics.append(p);
        const disabled = bookLibraryBusy || !bookLibraryConnection;
        bookExportMarkdownBtn.disabled = disabled;
        bookExportDocxBtn.disabled = disabled;
    }
}

function downloadBookTextFile(fileName, text, mime, options) {
    lastBookMarkdownExport = { fileName, markdown: text, options };
    const url = URL.createObjectURL(new Blob([text], { type: mime }));
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadBookBinaryFile(fileName, bytes, mime) {
    lastBookDocxExport = { fileName, bytes };
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function exportBookDocx() {
    await runBookLibraryAction('Building Word manuscript (.docx)…', async (db) => {
        if (bookEditing) await saveBookChapter();
        const bookId = bookLibrarySelect.value;
        const snapshot = await Store.loadBook(db, bookId);
        if (!snapshot) throw new Error('The current book could not be loaded.');
        const map = {};
        for (const f of snapshot.files) {
            if (f.kind === 'text' && f.role !== 'research') map[f.path] = f.text;
        }
        const built = DocxExport.build(map);
        if (!built.ok) {
            renderBookExportModal();
            throw new Error(built.message || 'Fix export-blocking problems before exporting.');
        }
        downloadBookBinaryFile(built.fileName, built.bytes,
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
        bookExportMessage.textContent = 'Exported ' + built.fileName + ' (' + built.chapterCount +
            (built.chapterCount === 1 ? ' chapter).' : ' chapters). Book folder unchanged.');
        return 'Exported ' + built.fileName;
    });
}

async function exportBookCombinedMarkdown() {
    await runBookLibraryAction('Building combined Markdown…', async (db) => {
        if (bookEditing) await saveBookChapter();
        const bookId = bookLibrarySelect.value;
        const snapshot = await Store.loadBook(db, bookId);
        if (!snapshot) throw new Error('The current book could not be loaded.');
        const map = {};
        for (const f of snapshot.files) {
            if (f.kind === 'text' && f.role !== 'research') map[f.path] = f.text;
        }
        const options = {
            includeNotes: bookExportIncludeNotes.checked,
            includeSynopses: bookExportIncludeSynopses.checked,
            includeBoneyards: bookExportIncludeBoneyards.checked
        };
        const built = MarkdownExport.build(map, options);
        if (!built.ok) {
            renderBookExportModal();
            throw new Error(built.message || 'Fix export-blocking problems before exporting.');
        }
        downloadBookTextFile(built.fileName, built.markdown, 'text/markdown;charset=utf-8', built.options);
        bookExportMessage.textContent = 'Exported ' + built.fileName + ' (' + built.chapterCount +
            (built.chapterCount === 1 ? ' chapter).' : ' chapters). Book folder unchanged.');
        return 'Exported ' + built.fileName;
    });
}

bookExportBtn.addEventListener('click', () => {
    bookExportIncludeNotes.checked = false;
    bookExportIncludeSynopses.checked = false;
    bookExportIncludeBoneyards.checked = false;
    renderBookExportModal();
    openModal(bookExportModal, { focus: '#bookExportMarkdownBtn' });
});
bookExportMarkdownBtn.addEventListener('click', exportBookCombinedMarkdown);
bookExportDocxBtn.addEventListener('click', exportBookDocx);
