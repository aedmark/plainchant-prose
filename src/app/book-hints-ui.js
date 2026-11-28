const bookEditorSurface = document.getElementById('bookEditorSurface');
const bookHintLayer = document.getElementById('bookHintLayer');
const bookHintText = document.getElementById('bookHintText');
const bookHintMeasure = document.getElementById('bookHintMeasure');
const bookHintsBtn = document.getElementById('bookHintsBtn');
const bookHintStatus = document.getElementById('bookHintStatus');
const bookForcedColours = window.matchMedia('(forced-colors: active)');
const MAX_HINT_SOURCE = 128 * 1024;
const MAX_HINT_MARKS = 4096;
let bookHintFile = null;
let bookHintsRequested = true;
let bookHintsFailed = false;
let bookHintsReady = false;
let bookHintTimer;

function clearBookHints() {
    clearTimeout(bookHintTimer);
    bookHintsReady = false;
    bookEditorSurface.classList.remove('book-hinted');
    bookHintText.replaceChildren();
    bookHintMeasure.value = '';
}

function stopBookHints(reason) {
    clearBookHints();
    bookHintsFailed = true;
    bookHintsBtn.setAttribute('aria-pressed', 'false');
    bookHintStatus.textContent = 'Colour hints are off. ' + reason;
}

function alignBookHints() {
    if (!bookHintsReady || !bookChapterEditor.clientWidth) return;
    if (bookForcedColours.matches) {
        stopBookHints('Forced colours are active.');
        return;
    }
    const { clientWidth, clientHeight, scrollHeight } = bookChapterEditor;
    bookHintLayer.style.width = clientWidth + 'px';
    bookHintLayer.style.height = clientHeight + 'px';
    // A short chapter's live scrollHeight is clamped to the viewport. A zero-height textarea exposes its wraps.
    let editorTextHeight = scrollHeight;
    if (scrollHeight <= clientHeight + 1) {
        bookHintMeasure.style.width = clientWidth + 'px';
        bookHintMeasure.value = bookChapterEditor.value;
        editorTextHeight = bookHintMeasure.scrollHeight;
    }
    const style = getComputedStyle(bookChapterEditor);
    // Chromium can include the reserved vertical scrollbar in textarea.scrollWidth.
    const editorInnerWidth = bookChapterEditor.offsetWidth - parseFloat(style.borderLeftWidth) -
        parseFloat(style.borderRightWidth);
    if (Math.abs(bookHintText.offsetHeight - editorTextHeight) > 2 || bookChapterEditor.scrollWidth > editorInnerWidth + 2) {
        stopBookHints('The marks did not line up with the editor. Choose Colour hints to retry.');
        return;
    }
    bookHintLayer.scrollTop = bookChapterEditor.scrollTop;
    bookEditorSurface.classList.add('book-hinted');
}

function paintBookHints() {
    const { path, text } = bookHintFile;
    if (bookForcedColours.matches) {
        stopBookHints('Forced colours are active.');
        return;
    }
    if (text.length > MAX_HINT_SOURCE) {
        stopBookHints('This chapter exceeds the colour hint size limit.');
        return;
    }
    try {
        const marks = Prose.hintRanges(text, Prose.parseChapter(text, path));
        if (marks.length > MAX_HINT_MARKS) {
            stopBookHints('This chapter has too many marks to colour.');
            return;
        }
        const fragment = document.createDocumentFragment();
        let start = 0;
        for (const mark of marks) {
            if (mark.start < start) throw new Error('Overlapping colour hint ranges');
            fragment.append(FileSync.canonicalText(text.slice(start, mark.start)));
            const span = document.createElement('span');
            span.className = 'book-hint-' + mark.kind;
            span.textContent = FileSync.canonicalText(text.slice(mark.start, mark.end));
            fragment.append(span);
            start = mark.end;
        }
        fragment.append(FileSync.canonicalText(text.slice(start)));
        if (fragment.textContent !== bookChapterEditor.value) throw new Error('The colour layer has stale text');
        // Keep the final empty line measurable when the manuscript ends in a newline.
        fragment.append('\u200b');
        bookHintText.replaceChildren(fragment);
        bookHintsReady = true;
        alignBookHints();
    } catch (error) {
        stopBookHints('The marks could not be displayed. Choose Colour hints to retry.');
    }
}

function scheduleBookHints() {
    clearBookHints();
    if (bookHintFile && bookHintsRequested && !bookHintsFailed) bookHintTimer = setTimeout(paintBookHints, 120);
}

function showBookHintChapter(file) {
    bookHintFile = file;
    bookHintsFailed = false;
    bookEditorSurface.hidden = bookHintsBtn.hidden = !file;
    bookHintsBtn.setAttribute('aria-pressed', String(Boolean(file) && bookHintsRequested));
    bookHintStatus.textContent = '';
    scheduleBookHints();
}

bookHintsBtn.addEventListener('click', () => {
    bookHintsRequested = bookHintsFailed || !bookHintsRequested;
    showBookHintChapter(bookHintFile);
});
bookChapterEditor.addEventListener('scroll', () => { bookHintLayer.scrollTop = bookChapterEditor.scrollTop; });
bookForcedColours.addEventListener('change', alignBookHints);
document.fonts?.addEventListener('loadingdone', alignBookHints);
if (typeof ResizeObserver === 'function') new ResizeObserver(alignBookHints).observe(bookChapterEditor);
window.addEventListener('resize', alignBookHints);
