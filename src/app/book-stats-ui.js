const bookWordCounts = document.getElementById('bookWordCounts');
const bookCountSelection = document.getElementById('bookCountSelection');
const bookCountScene = document.getElementById('bookCountScene');
const bookCountChapter = document.getElementById('bookCountChapter');
const bookCountBook = document.getElementById('bookCountBook');
const bookCountNarration = document.getElementById('bookCountNarration');
const bookTargetsBtn = document.getElementById('bookTargetsBtn');
const bookTargetsModal = document.getElementById('book-targets-modal');
const bookTargetsForm = document.getElementById('bookTargetsForm');
const bookTargetsError = document.getElementById('bookTargetsError');
const bookTargetInput = document.getElementById('bookTargetInput');
const bookChapterTargetLabel = document.getElementById('bookChapterTargetLabel');
const bookChapterTargetInput = document.getElementById('bookChapterTargetInput');
const bookTargetProgressText = document.getElementById('bookTargetProgressText');
const bookTargetMeter = document.getElementById('bookTargetMeter');
const bookChapterProgressText = document.getElementById('bookChapterProgressText');
const bookChapterTargetMeter = document.getElementById('bookChapterTargetMeter');
const bookTargetsToday = document.getElementById('bookTargetsToday');
const bookTargetsStreak = document.getElementById('bookTargetsStreak');
const bookTargetsHistoryList = document.getElementById('bookTargetsHistoryList');
const bookTargetsMessage = document.getElementById('bookTargetsMessage');
const bookTargetsSaveBtn = document.getElementById('bookTargetsSaveBtn');
const bookNarrationWpmInput = document.getElementById('bookNarrationWpmInput');
const bookNarrationBook = document.getElementById('bookNarrationBook');
const bookNarrationChapter = document.getElementById('bookNarrationChapter');
const bookNarrationScene = document.getElementById('bookNarrationScene');

function currentNarrationWpm() {
    return typeof settings !== 'undefined' ? Narration.effectiveWpm(settings.narrationWpm) : Narration.DEFAULT_WPM;
}

let bookStatsCache = null;
let bookStatsTimer = 0;
let bookTargetsState = { bookId: null, record: null, unavailable: false, error: '' };
let bookTargetsBaseline = { bookId: null, dateKey: null, startWords: 0 };
let bookTargetsLoadToken = 0;

function formatWordCountLabel(prefix, count) {
    return prefix + ': ' + count + (count === 1 ? ' word' : ' words');
}

function formatTargetCountLabel(prefix, words, target) {
    if (!target) return formatWordCountLabel(prefix, words);
    const pct = Math.min(100, Math.round((words / target) * 100));
    return prefix + ': ' + words + ' / ' + target + ' words (' + pct + '%)';
}

function formatNetWords(net) {
    if (net > 0) return '+' + net;
    return String(net);
}

function activeTargetsRecord(bookId) {
    if (bookTargetsState.bookId === bookId && bookTargetsState.record) return bookTargetsState.record;
    return Stats.normalizeTargetRecord(bookId, null);
}

function updateBookTargetsButton() {
    bookTargetsBtn.disabled = bookLibraryBusy || !bookLibraryConnection || !bookSourceFiles.size;
}

async function loadBookTargets(db, bookId) {
    const token = ++bookTargetsLoadToken;
    if (!db || !bookId || !bookSourceFiles.size) {
        bookTargetsState = { bookId: null, record: null, unavailable: false, error: '' };
        bookTargetsBaseline = { bookId: null, dateKey: null, startWords: 0 };
        refreshBookWordCounts();
        return;
    }
    const todayKey = Stats.localDateKey(Date.now());
    const bookWords = Stats.countBook(bookBinderFileMap()).words;
    try {
        const raw = await Store.loadTarget(db, bookId);
        if (token !== bookTargetsLoadToken) return;
        const record = Stats.normalizeTargetRecord(bookId, raw);
        bookTargetsState = { bookId, record, unavailable: false, error: '' };
        if (bookTargetsBaseline.bookId !== bookId || bookTargetsBaseline.dateKey !== todayKey) {
            const existingToday = record.daily[todayKey];
            bookTargetsBaseline = {
                bookId,
                dateKey: todayKey,
                startWords: existingToday ? existingToday.startWords : bookWords
            };
        }
    } catch (error) {
        if (token !== bookTargetsLoadToken) return;
        bookTargetsState = {
            bookId,
            record: Stats.normalizeTargetRecord(bookId, null),
            unavailable: true,
            error: 'Statistics could not be loaded. Opening and editing the manuscript are unaffected.'
        };
    }
    refreshBookWordCounts();
    if (bookTargetsModal.classList.contains('active')) renderBookTargetsModal(false);
}

async function recordBookDailyProgress() {
    try {
        const db = bookLibraryConnection;
        const bookId = bookLibrarySelect.value;
        if (!db || !bookId || !bookSourceFiles.size || bookTargetsState.bookId !== bookId || bookTargetsState.unavailable) {
            return;
        }
        const now = Date.now();
        const todayKey = Stats.localDateKey(now);
        const words = Stats.countBook(bookBinderFileMap()).words;
        const baseline = (bookTargetsBaseline.bookId === bookId && bookTargetsBaseline.dateKey === todayKey)
            ? bookTargetsBaseline.startWords : words;
        const current = activeTargetsRecord(bookId);
        const next = Stats.recordDailyProgress(current, words, todayKey, now, baseline);
        const prevEntry = current.daily[todayKey];
        const nextEntry = next.daily[todayKey];
        if (prevEntry && nextEntry && prevEntry.startWords === nextEntry.startWords &&
            prevEntry.endWords === nextEntry.endWords) {
            return;
        }
        await Store.putTarget(db, next);
        if (bookTargetsState.bookId !== bookId) return;
        bookTargetsState.record = next;
        bookTargetsState.error = '';
        refreshBookWordCounts();
        if (bookTargetsModal.classList.contains('active')) renderBookTargetsModal(true);
    } catch (error) {
        if (bookTargetsState.bookId === bookLibrarySelect.value) {
            bookTargetsState.error = 'Daily history could not be saved. Manuscript edits are unaffected.';
            if (bookTargetsModal.classList.contains('active')) renderBookTargetsModal(true);
        }
    }
}

function activeChapterStats(file) {
    if (!file || file.role !== 'chapter') return null;
    if (bookStatsCache && bookStatsCache.path === file.path && bookStatsCache.text === file.text) {
        return bookStatsCache;
    }
    const chapter = Prose.parseChapter(file.text, file.path);
    const stats = Stats.countChapter(chapter);
    bookStatsCache = { path: file.path, text: file.text, chapter: chapter, stats: stats };
    return bookStatsCache;
}

function updateBookSelectionWordCount() {
    const file = bookSourceFiles.get(bookSourceSelect.value);
    const cached = activeChapterStats(file);
    if (!cached) {
        bookCountSelection.hidden = true;
        bookCountSelection.textContent = '';
        bookCountScene.hidden = true;
        bookCountScene.textContent = '';
        return;
    }
    const editing = Boolean(bookEditing) && !bookChapterEditor.hidden;
    let sceneIdx = 0;
    if (editing) {
        const sel = selectedBookRange();
        const raw = Splice.fromTextarea(file.text, sel.start, sel.end);
        const found = cached.stats.scenes.findIndex((s) => raw.start >= s.range.start && raw.start <= s.range.end);
        if (found !== -1) sceneIdx = found;
        if (raw.end > raw.start) {
            const selWords = Stats.countSelection(file.text, raw.start, raw.end, cached.chapter);
            bookCountSelection.hidden = false;
            bookCountSelection.textContent = formatWordCountLabel('Selection', selWords);
        } else {
            bookCountSelection.hidden = true;
            bookCountSelection.textContent = '';
        }
    } else {
        bookCountSelection.hidden = true;
        bookCountSelection.textContent = '';
    }
    const scene = cached.stats.scenes[sceneIdx];
    if (scene) {
        bookCountScene.hidden = false;
        bookCountScene.textContent = formatWordCountLabel('Scene ' + (sceneIdx + 1), scene.words);
    } else {
        bookCountScene.hidden = true;
        bookCountScene.textContent = '';
    }
}

function refreshBookWordCounts() {
    clearTimeout(bookStatsTimer);
    bookStatsTimer = 0;
    updateBookTargetsButton();
    if (!bookSourceFiles.size) {
        bookWordCounts.hidden = true;
        bookStatsCache = null;
        return;
    }
    bookWordCounts.hidden = false;
    const bookId = bookLibrarySelect.value;
    const record = activeTargetsRecord(bookId);
    const bookStats = Stats.countBook(bookBinderFileMap());
    const bookEst = Narration.estimateBook(bookStats, currentNarrationWpm());
    bookCountBook.textContent = formatTargetCountLabel('Book', bookStats.words, record.bookTarget);
    bookCountNarration.textContent = 'Narration: ' + bookEst.formatted + ' (' + bookEst.wpm + ' wpm)';

    const file = bookSourceFiles.get(bookSourceSelect.value);
    const cached = activeChapterStats(file);
    if (cached) {
        bookCountChapter.hidden = false;
        bookCountChapter.textContent = formatTargetCountLabel('Chapter', cached.stats.words,
            record.chapterTargets[file.path] || null);
    } else {
        bookCountChapter.hidden = true;
        bookCountChapter.textContent = '';
    }
    updateBookSelectionWordCount();
}

function renderBookTargetsHistory(history) {
    bookTargetsHistoryList.replaceChildren();
    if (!history.length) {
        const empty = document.createElement('p');
        empty.textContent = 'No daily history recorded yet.';
        bookTargetsHistoryList.append(empty);
        return;
    }
    const table = document.createElement('table');
    table.className = 'book-folder-comparison-table';
    table.setAttribute('aria-label', 'Recent daily history');
    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    ['Date', 'Start', 'End', 'Net'].forEach((label) => {
        const th = document.createElement('th');
        th.scope = 'col';
        th.textContent = label;
        headRow.append(th);
    });
    thead.append(headRow);
    const tbody = document.createElement('tbody');
    history.slice(0, 14).forEach((entry) => {
        const tr = document.createElement('tr');
        const dateCell = document.createElement('th');
        dateCell.scope = 'row';
        dateCell.textContent = entry.date;
        const startCell = document.createElement('td');
        startCell.textContent = String(entry.startWords);
        const endCell = document.createElement('td');
        endCell.textContent = String(entry.endWords);
        const netCell = document.createElement('td');
        netCell.textContent = formatNetWords(entry.netWords);
        tr.append(dateCell, startCell, endCell, netCell);
        tbody.append(tr);
    });
    table.append(thead, tbody);
    bookTargetsHistoryList.append(table);
}

function renderBookTargetsModal(preserveInputs) {
    const bookId = bookLibrarySelect.value;
    const record = activeTargetsRecord(bookId);
    const file = bookSourceFiles.get(bookSourceSelect.value);
    const chapterPath = file && file.role === 'chapter' ? file.path : null;
    const todayKey = Stats.localDateKey(Date.now());
    const bookStats = bookSourceFiles.size ? Stats.countBook(bookBinderFileMap()) : { words: 0, chapters: [] };
    const summary = Stats.summarizeTargets(record, bookStats, chapterPath, todayKey);

    if (bookTargetsState.error) {
        bookTargetsError.hidden = false;
        bookTargetsError.textContent = bookTargetsState.error;
    } else {
        bookTargetsError.hidden = true;
        bookTargetsError.textContent = '';
    }

    if (!preserveInputs) {
        bookTargetInput.value = summary.bookTarget ? String(summary.bookTarget) : '';
        bookChapterTargetInput.value = summary.chapterTarget ? String(summary.chapterTarget) : '';
        bookTargetsMessage.textContent = '';
    }

    bookChapterTargetLabel.textContent = chapterPath ? 'Chapter target (' + chapterPath + ')' : 'Chapter word target';
    bookChapterTargetInput.disabled = !chapterPath || bookTargetsState.unavailable;
    bookTargetInput.disabled = bookTargetsState.unavailable;
    bookTargetsSaveBtn.disabled = bookTargetsState.unavailable || !bookLibraryConnection || !bookSourceFiles.size;

    bookTargetProgressText.textContent = formatTargetCountLabel('Book', summary.bookWords, summary.bookTarget);
    if (summary.bookPercent !== null) {
        bookTargetMeter.hidden = false;
        bookTargetMeter.value = summary.bookPercent;
    } else {
        bookTargetMeter.hidden = true;
    }

    if (chapterPath && summary.chapterWords !== null) {
        bookChapterProgressText.hidden = false;
        bookChapterProgressText.textContent = formatTargetCountLabel('Chapter', summary.chapterWords, summary.chapterTarget);
        if (summary.chapterPercent !== null) {
            bookChapterTargetMeter.hidden = false;
            bookChapterTargetMeter.value = summary.chapterPercent;
        } else {
            bookChapterTargetMeter.hidden = true;
        }
    } else {
        bookChapterProgressText.hidden = true;
        bookChapterProgressText.textContent = '';
        bookChapterTargetMeter.hidden = true;
    }

    bookTargetsToday.textContent = 'Today: ' + formatNetWords(summary.today.netWords) +
        (Math.abs(summary.today.netWords) === 1 ? ' word' : ' words');
    bookTargetsStreak.textContent = 'Streak: ' + summary.streak + (summary.streak === 1 ? ' day' : ' days');

    const wpm = currentNarrationWpm();
    if (!preserveInputs) bookNarrationWpmInput.value = String(wpm);
    const bookEst = Narration.estimateBook(bookStats, wpm);
    bookNarrationBook.textContent = 'Book: ' + bookEst.formatted + ' at ' + bookEst.wpm + ' wpm';
    const cached = activeChapterStats(file);
    if (cached) {
        const chEst = Narration.estimateChapter(cached.stats, wpm);
        bookNarrationChapter.hidden = false;
        bookNarrationChapter.textContent = 'Chapter: ' + chEst.formatted + ' (' + chEst.words + ' words)';
        let sceneIdx = 0;
        if (Boolean(bookEditing) && !bookChapterEditor.hidden) {
            const raw = Splice.fromTextarea(file.text, selectedBookRange().start, selectedBookRange().end);
            const found = cached.stats.scenes.findIndex((s) => raw.start >= s.range.start && raw.start <= s.range.end);
            if (found !== -1) sceneIdx = found;
        }
        const sc = chEst.scenes[sceneIdx];
        if (sc) {
            bookNarrationScene.hidden = false;
            bookNarrationScene.textContent = 'Scene ' + (sceneIdx + 1) + ': ' + sc.formatted + ' (' + sc.words + ' words)';
        } else {
            bookNarrationScene.hidden = true;
        }
    } else {
        bookNarrationChapter.hidden = true;
        bookNarrationScene.hidden = true;
    }

    renderBookTargetsHistory(summary.history);
}

function parseTargetField(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return { ok: true, value: null };
    if (!/^\d+$/.test(trimmed)) return { ok: false, value: null };
    return { ok: true, value: Number(trimmed) };
}

async function saveBookTargetsForm() {
    bookTargetsMessage.textContent = '';
    const wpmTrimmed = String(bookNarrationWpmInput.value || '').trim();
    const wpmVal = /^\d+$/.test(wpmTrimmed) ? Number(wpmTrimmed) : NaN;
    const wpmCheck = Narration.normalizeWpm(wpmVal);
    if (!wpmCheck.ok) {
        bookTargetsMessage.textContent = wpmCheck.message;
        return;
    }
    if (typeof setSetting === 'function') setSetting('narrationWpm', wpmCheck.wpm);

    const db = bookLibraryConnection;
    const bookId = bookLibrarySelect.value;
    if (!db || !bookId || bookTargetsState.unavailable) {
        bookTargetsMessage.textContent = 'Reading rate saved.';
        return;
    }

    const bookParsed = parseTargetField(bookTargetInput.value);
    if (!bookParsed.ok) {
        bookTargetsMessage.textContent = 'Book target must be a whole number from 1 to 10,000,000.';
        return;
    }
    const patch = { bookTarget: bookParsed.value };

    const file = bookSourceFiles.get(bookSourceSelect.value);
    if (file && file.role === 'chapter') {
        const chParsed = parseTargetField(bookChapterTargetInput.value);
        if (!chParsed.ok) {
            bookTargetsMessage.textContent = 'Chapter target must be a whole number from 1 to 10,000,000.';
            return;
        }
        patch.chapterTarget = { path: file.path, target: chParsed.value };
    }

    const updated = Stats.updateTargets(activeTargetsRecord(bookId), patch, Date.now());
    if (!updated.ok) {
        bookTargetsMessage.textContent = updated.message;
        return;
    }

    try {
        await Store.putTarget(db, updated.record);
        if (bookTargetsState.bookId === bookId) {
            bookTargetsState.record = updated.record;
            bookTargetsState.error = '';
        }
        refreshBookWordCounts();
        renderBookTargetsModal(false);
        bookTargetsMessage.textContent = 'Targets saved locally.';
    } catch (error) {
        bookTargetsMessage.textContent = 'Targets could not be saved. Manuscript editing is unaffected.';
    }
}

bookTargetsBtn.addEventListener('click', () => {
    renderBookTargetsModal(false);
    openModal(bookTargetsModal, { focus: '#bookTargetInput' });
});
bookTargetsForm.addEventListener('submit', (event) => {
    event.preventDefault();
    saveBookTargetsForm();
});
bookNarrationWpmInput.addEventListener('change', () => {
    const trimmed = bookNarrationWpmInput.value.trim();
    const parsed = /^\d+$/.test(trimmed) ? Number(trimmed) : NaN;
    const check = Narration.normalizeWpm(parsed);
    if (check.ok && typeof setSetting === 'function') setSetting('narrationWpm', check.wpm);
});

function scheduleBookWordCounts() {
    clearTimeout(bookStatsTimer);
    bookStatsTimer = setTimeout(() => { bookStatsTimer = 0; refreshBookWordCounts(); }, 180);
}

['select', 'keyup', 'mouseup'].forEach((type) => {
    bookChapterEditor.addEventListener(type, updateBookSelectionWordCount);
});
document.addEventListener('selectionchange', () => {
    if (document.activeElement === bookChapterEditor) updateBookSelectionWordCount();
});
