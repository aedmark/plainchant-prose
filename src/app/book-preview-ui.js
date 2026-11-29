const bookPreviewBtn = document.getElementById('bookPreviewBtn');
const bookReadingPreview = document.getElementById('bookReadingPreview');
const bookPreviewContent = document.getElementById('bookPreviewContent');
const bookChapterSurfaces = document.getElementById('bookChapterSurfaces');
let bookPreviewEnabled = false;
let bookPreviewFrame = 0;
let renderedBookPreview = null;

function updateBookPreview() {
    const file = bookSourceFiles.get(bookSourceSelect.value);
    const available = file?.role === 'chapter' && !bookWorkspace.classList.contains('book-focus');
    const visible = available && bookPreviewEnabled;
    bookPreviewBtn.hidden = !available;
    bookPreviewBtn.setAttribute('aria-pressed', String(visible));
    bookReadingPreview.hidden = !visible;
    bookLibrarySource.hidden = !file || !bookChapterEditor.hidden || visible;
    bookChapterSurfaces.classList.toggle('book-split-preview', Boolean(visible && !bookChapterEditor.hidden));
    scheduleBookPreview();
}

function scheduleBookPreview() {
    if (!bookReadingPreview.hidden && !bookPreviewFrame) {
        bookPreviewFrame = requestAnimationFrame(renderBookPreview);
    }
}

function highlightBookPreviewMatches(rootNode, query, caseSensitive) {
    if (!query) return;
    const matches = Finding.findAll(rootNode.textContent || '', query, { caseSensitive });
    if (!matches.length) return;
    const walker = document.createTreeWalker(rootNode, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let current;
    while ((current = walker.nextNode())) nodes.push(current);
    for (const textNode of nodes) {
        const value = textNode.nodeValue || '';
        const hits = Finding.findAll(value, query, { caseSensitive });
        if (!hits.length) continue;
        const frag = document.createDocumentFragment();
        let cursor = 0;
        for (const hit of hits) {
            if (hit.start > cursor) frag.append(document.createTextNode(value.slice(cursor, hit.start)));
            const mark = document.createElement('mark');
            mark.className = 'book-preview-match';
            mark.textContent = value.slice(hit.start, hit.end);
            frag.append(mark);
            cursor = hit.end;
        }
        if (cursor < value.length) frag.append(document.createTextNode(value.slice(cursor)));
        textNode.replaceWith(frag);
    }
}

function renderBookPreview() {
    bookPreviewFrame = 0;
    if (bookReadingPreview.hidden) return;
    const file = bookSourceFiles.get(bookSourceSelect.value);
    const findQuery = typeof bookFindOpen !== 'undefined' && bookFindOpen ? bookFindInput.value : '';
    const findCase = typeof bookFindCaseSensitive !== 'undefined' ? Boolean(bookFindCaseSensitive) : false;
    if (file === renderedBookPreview?.file && file.text === renderedBookPreview.text &&
        findQuery === renderedBookPreview.findQuery && findCase === renderedBookPreview.findCase) return;

    const chapter = Prose.parseChapter(file.text, file.path);
    const template = document.createElement('template');
    // Prose.toHTML escapes source text and emits only the grammar's reading elements.
    template.innerHTML = Prose.toHTML(chapter);
    if (findQuery) highlightBookPreviewMatches(template.content, findQuery, findCase);
    for (const note of template.content.querySelectorAll('.endnotes li')) note.tabIndex = -1;
    if (!template.content.childElementCount) {
        const message = document.createElement('p');
        message.textContent = chapter.diagnostics.some((diagnostic) => diagnostic.code === 'source-too-large')
            ? 'This chapter exceeds the reading preview size limit.'
            : 'This chapter has no printable text yet.';
        template.content.append(message);
    }

    if (renderedBookPreview?.bookId === file.bookId && renderedBookPreview.path === file.path) {
        patchBookPreview(template.content);
    } else {
        bookPreviewContent.replaceChildren(template.content);
        bookReadingPreview.scrollTop = 0;
    }
    renderedBookPreview = { file, text: file.text, bookId: file.bookId, path: file.path, findQuery, findCase };
}

function patchBookPreview(fragment) {
    const before = Array.from(bookPreviewContent.children);
    const after = Array.from(fragment.children);
    let start = 0;
    let beforeEnd = before.length;
    let afterEnd = after.length;
    while (start < beforeEnd && start < afterEnd && before[start].isEqualNode(after[start])) start++;
    // Preserve unchanged blocks on both sides of an edit so a live refresh leaves their DOM and focus intact.
    while (start < beforeEnd && start < afterEnd && before[beforeEnd - 1].isEqualNode(after[afterEnd - 1])) {
        beforeEnd--;
        afterEnd--;
    }
    for (const block of before.slice(start, beforeEnd)) block.remove();
    const changed = document.createDocumentFragment();
    for (const block of after.slice(start, afterEnd)) changed.append(block);
    if (changed.childElementCount) bookPreviewContent.insertBefore(changed, before[beforeEnd] || null);
}

bookPreviewBtn.addEventListener('click', () => {
    bookPreviewEnabled = !bookPreviewEnabled;
    updateBookPreview();
});

bookPreviewContent.addEventListener('click', (event) => {
    const reference = event.target.closest('a[role="doc-noteref"]');
    if (!reference || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const note = document.getElementById(reference.getAttribute('href').slice(1));
    if (!note || !bookPreviewContent.contains(note)) return;
    event.preventDefault();
    note.focus();
});
