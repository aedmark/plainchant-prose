const bookFindBtn = document.getElementById('bookFindBtn');
const bookFindPanel = document.getElementById('bookFindPanel');
const bookFindInput = document.getElementById('bookFindInput');
const bookFindCaseBtn = document.getElementById('bookFindCaseBtn');
const bookFindPrevBtn = document.getElementById('bookFindPrevBtn');
const bookFindNextBtn = document.getElementById('bookFindNextBtn');
const bookFindCloseBtn = document.getElementById('bookFindCloseBtn');
const bookReplaceInput = document.getElementById('bookReplaceInput');
const bookReplaceAllBtn = document.getElementById('bookReplaceAllBtn');
const bookFindSummary = document.getElementById('bookFindSummary');
const bookFindResults = document.getElementById('bookFindResults');

let bookFindOpen = false;
let bookFindCaseSensitive = false;
let bookFindCurrent = -1;
let bookFindMatches = [];

function updateBookFind() {
    const available = bookSourceFiles.size > 0 && !bookWorkspace.classList.contains('book-focus');
    const visible = available && bookFindOpen;
    bookFindBtn.hidden = !available;
    bookFindBtn.setAttribute('aria-pressed', String(visible));
    bookFindPanel.hidden = !visible;
    if (visible) refreshBookFind();
}

function setBookFindOpen(open, focusReplace) {
    bookFindOpen = Boolean(open);
    updateBookFind();
    if (bookFindOpen && !bookFindPanel.hidden) {
        const target = focusReplace ? bookReplaceInput : bookFindInput;
        target.focus();
        target.select();
    } else {
        scheduleBookPreview();
    }
}

function jumpToBookFindMatch(index) {
    if (!bookFindMatches.length) return;
    bookFindCurrent = ((index % bookFindMatches.length) + bookFindMatches.length) % bookFindMatches.length;
    const match = bookFindMatches[bookFindCurrent];
    if (typeof bookCorkboardEnabled !== 'undefined' && bookCorkboardEnabled) {
        bookCorkboardEnabled = false;
        updateBookCorkboard();
    }
    selectBookSource(match.path);
    if (bookEditing && !bookChapterEditor.hidden && !bookChapterEditor.readOnly) {
        const file = bookSourceFiles.get(match.path);
        const start = FileSync.canonicalText(file.text.slice(0, match.start)).length;
        const end = FileSync.canonicalText(file.text.slice(0, match.end)).length;
        bookChapterEditor.focus();
        bookChapterEditor.setSelectionRange(start, end);
    }
    const items = bookFindResults.querySelectorAll('.book-find-item');
    items.forEach((item, idx) => item.setAttribute('aria-current', idx === bookFindCurrent ? 'true' : 'false'));
}

function refreshBookFind() {
    bookFindResults.replaceChildren();
    bookFindMatches = [];
    bookFindCurrent = -1;
    const query = bookFindInput.value;
    if (!query) {
        bookFindSummary.textContent = '';
        bookFindPrevBtn.disabled = true;
        bookFindNextBtn.disabled = true;
        bookReplaceAllBtn.disabled = true;
        scheduleBookPreview();
        return;
    }
    const found = BookChange.findInBook(bookBinderFileMap(), query, { caseSensitive: bookFindCaseSensitive });
    const replaceText = bookReplaceInput.value;
    const showPreview = replaceText !== '' || document.activeElement === bookReplaceInput;
    const busy = bookLibraryBusy || !bookLibraryConnection;

    found.chapters.forEach((chapter) => {
        chapter.matches.forEach((match) => {
            const idx = bookFindMatches.length;
            bookFindMatches.push({ ...match, title: chapter.title });
            const li = document.createElement('li');
            li.className = 'book-find-item';
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'book-find-match-btn';
            const loc = document.createElement('span');
            loc.className = 'book-find-loc';
            loc.textContent = chapter.title + ' (' + match.line + ':' + match.column + ') ';
            const snippet = document.createElement('span');
            snippet.className = 'book-find-snippet';
            snippet.append(document.createTextNode(match.before));
            if (showPreview) {
                const del = document.createElement('del');
                del.className = 'book-find-del';
                del.textContent = match.hit;
                const ins = document.createElement('ins');
                ins.className = 'book-find-ins';
                ins.textContent = replaceText;
                snippet.append(del, ins);
            } else {
                const hit = document.createElement('mark');
                hit.className = 'book-find-hit';
                hit.textContent = match.hit;
                snippet.append(hit);
            }
            snippet.append(document.createTextNode(match.after));
            btn.append(loc, snippet);
            btn.addEventListener('click', () => jumpToBookFindMatch(idx));
            li.append(btn);
            bookFindResults.append(li);
        });
    });

    if (!found.total) {
        bookFindSummary.textContent = 'No matches';
    } else {
        bookFindSummary.textContent = found.total + (found.total === 1 ? ' match' : ' matches') +
            ' in ' + found.chapters.length + (found.chapters.length === 1 ? ' chapter' : ' chapters') +
            (found.truncated ? ' (truncated)' : '');
    }
    bookFindPrevBtn.disabled = !found.total;
    bookFindNextBtn.disabled = !found.total;
    bookReplaceAllBtn.disabled = busy || !found.total || found.truncated;
    scheduleBookPreview();
}

async function applyBookFindReplaceAll() {
    if (!bookFindMatches.length) return;
    const reviewed = bookFindMatches.map((m) => ({
        path: m.path, start: m.start, end: m.end, expected: m.hit
    }));
    const plan = BookChange.planReplace(bookBinderFileMap(), bookFindInput.value, bookReplaceInput.value, {
        caseSensitive: bookFindCaseSensitive,
        matches: reviewed
    });
    const ok = await commitBookBinderPlan(plan, true, plan.label);
    if (ok) refreshBookFind();
}

bookFindBtn.addEventListener('click', () => setBookFindOpen(!bookFindOpen, false));
bookFindCloseBtn.addEventListener('click', () => {
    setBookFindOpen(false, false);
    bookFindBtn.focus();
});
bookFindCaseBtn.addEventListener('click', () => {
    bookFindCaseSensitive = !bookFindCaseSensitive;
    bookFindCaseBtn.setAttribute('aria-pressed', String(bookFindCaseSensitive));
    refreshBookFind();
});
bookFindInput.addEventListener('input', refreshBookFind);
bookReplaceInput.addEventListener('input', refreshBookFind);
bookFindPrevBtn.addEventListener('click', () => jumpToBookFindMatch(bookFindCurrent - 1));
bookFindNextBtn.addEventListener('click', () => jumpToBookFindMatch(bookFindCurrent + 1));
bookReplaceAllBtn.addEventListener('click', applyBookFindReplaceAll);
bookFindPanel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setBookFindOpen(false, false);
        bookFindBtn.focus();
    } else if (event.key === 'Enter' && event.target === bookFindInput) {
        event.preventDefault();
        jumpToBookFindMatch(event.shiftKey ? bookFindCurrent - 1 : bookFindCurrent + 1);
    }
});
