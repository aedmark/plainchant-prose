const bookChapterEditor = document.getElementById('bookChapterEditor');
const bookEditBtn = document.getElementById('bookEditBtn');
const bookFocusBtn = document.getElementById('bookFocusBtn');
const bookSaveBtn = document.getElementById('bookSaveBtn');
const bookDoneBtn = document.getElementById('bookDoneBtn');
const MAX_BOOK_UNDO = 100;
const MAX_BOOK_UNDO_UNITS = 2 * StoreSchema.MAX_TEXT_LENGTH;
let bookEditing = null;
let bookBeforeInput = null;

async function claimBookEditLock(bookId) {
    if (!navigator.locks) throw new Error('This window can show saved chapters. Editing requires browser lock support.');
    let acquired, reject, release;
    const ready = new Promise((resolve, fail) => { acquired = resolve; reject = fail; });
    const held = new Promise((resolve) => { release = resolve; });
    const request = navigator.locks.request('plainchant-prose:book-editor:' + bookId, { ifAvailable: true }, (lock) => {
        acquired(Boolean(lock));
        if (lock) return held;
    });
    request.catch(reject);
    if (!(await ready)) throw new Error('This book is being edited in another tab. Saved chapters are available here.');
    return async () => { release(); await request; };
}

function canEditBookState(state) {
    return ['saved', 'recovered', 'dirty', 'saving', 'save-failed', 'recovery-blocked'].includes(state.status) &&
        state.warning !== 'book-revision-conflict';
}

function setBookFocus(enabled) {
    bookWorkspace.classList.toggle('book-focus', enabled);
    bookFocusBtn.setAttribute('aria-pressed', String(enabled));
    bookFocusBtn.title = enabled ? 'Exit focus mode (Esc)' : '';
    bookFocusBtn.disabled = !enabled && bookChapterEditor.readOnly;
    updateBookPreview();
    if (typeof updateBookCorkboard === 'function') updateBookCorkboard();
    if (typeof updateBookFind === 'function') updateBookFind();
}

function updateBookEditorControls() {
    const chapter = bookSourceFiles.get(bookSourceSelect.value)?.role === 'chapter';
    bookEditBtn.hidden = !chapter || Boolean(bookEditing);
    bookEditBtn.disabled = bookLibraryBusy || !bookLibraryConnection;
    bookSaveBtn.hidden = bookDoneBtn.hidden = !bookEditing;
    bookSaveBtn.disabled = bookDoneBtn.disabled = bookLibraryBusy || !bookLibraryConnection;
    bookChapterEditor.readOnly = bookLibraryBusy || !bookLibraryConnection || !bookEditing ||
        !canEditBookState(bookEditing.session.state());
    bookFocusBtn.hidden = bookChapterEditor.hidden;
    bookFocusBtn.disabled = bookChapterEditor.readOnly && !bookWorkspace.classList.contains('book-focus');
}

function showBookChapter(file) {
    bookChapterEditor.hidden = !bookEditing || file?.role !== 'chapter';
    if (bookChapterEditor.hidden) setBookFocus(false);
    bookChapterEditor.value = bookChapterEditor.hidden ? '' : file.text;
    showBookHintChapter(bookChapterEditor.hidden ? null : file);
    bookBeforeInput = null;
    if (bookEditing) {
        bookEditing.undo = [];
        bookEditing.redo = [];
        bookEditing.undoUnits = 0;
    }
}

function bookEditStatus(state) {
    if (state.warning === 'book-revision-conflict') return 'This book changed elsewhere. Your local edits need recovery before editing can continue.';
    if (state.status === 'pending-intent' || state.status === 'recovery-pending-intent') {
        return 'Resolve the pending book operation before editing.';
    }
    if (state.status === 'save-failed' || state.status === 'recovery-blocked') {
        return 'Changes are still open. Local saving failed (' + state.warning + ').';
    }
    if (state.status.startsWith('recovery-')) return 'This book needs recovery before editing can continue.';
    if (state.status === 'book-missing' || state.status === 'deleted') return 'This book is no longer available for editing.';
    if (state.warning === 'emergency-unavailable') return 'The emergency buffer is unavailable. Keep this tab open until the book is saved.';
    if (state.status === 'dirty') return 'Unsaved changes';
    if (state.status === 'saving') return 'Saving locally…';
    if (state.status === 'recovered') return 'Recovered unsaved changes';
    return 'Saved locally';
}

async function startBookEditing(db) {
    const path = bookSourceSelect.value;
    const bookId = bookLibrarySelect.value;
    const release = await claimBookEditLock(bookId);
    let session;
    try {
        session = ProsePersistence.create({ db, bookId, onState(state) {
            if (bookEditing?.session !== session) return;
            updateBookEditorControls();
            if (!bookLibraryBusy) setBookLibraryStatus(bookEditStatus(state));
            if (state.status === 'saved' && typeof recordBookDailyProgress === 'function') recordBookDailyProgress();
            if (state.status === 'saved' && typeof maybeTakeAutoBookVersion === 'function') maybeTakeAutoBookVersion(db, bookId);
        } });
        const state = await session.open();
        if (!canEditBookState(state)) throw new Error(bookEditStatus(state));
        const snapshot = session.snapshot();
        if (!snapshot.files.some((file) => file.path === path && file.role === 'chapter')) {
            throw new Error('The selected chapter is no longer available. Reopen Books to refresh the source list.');
        }
        bookEditing = { session, release, size: snapshot.files.reduce((total, file) => total + StoreSchema.fileSize(file), 0),
            undo: [], redo: [], undoUnits: 0 };
        showBookSnapshot(snapshot, path);
        return state.status === 'recovered' || state.warning ? bookEditStatus(state) : 'Editing chapter source';
    } catch (error) {
        bookEditing = null;
        if (session) session.dispose();
        await release();
        throw error;
    }
}

async function saveBookChapter() {
    const state = await bookEditing.session.save();
    if (state.dirtyPaths.length) throw new Error(bookEditStatus(state));
    if (typeof recordBookDailyProgress === 'function') await recordBookDailyProgress();
    if (typeof maybeTakeAutoBookVersion === 'function' && bookLibraryConnection && bookLibrarySelect.value) {
        await maybeTakeAutoBookVersion(bookLibraryConnection, bookLibrarySelect.value);
    }
    return bookEditStatus(state);
}

async function finishBookEditing() {
    const message = await saveBookChapter();
    const active = bookEditing;
    bookEditing = null;
    active.session.dispose();
    await active.release();
    showBookSource();
    return message;
}

function selectedBookRange() {
    return { start: bookChapterEditor.selectionStart, end: bookChapterEditor.selectionEnd };
}

function writeBookChapter(file, next, selection) {
    const size = bookEditing.size + 2 * (next.length - file.text.length);
    if (next.length > StoreSchema.MAX_TEXT_LENGTH || size > StoreSchema.MAX_BOOK_SIZE) {
        throw new Error('This edit would exceed the local chapter or book size limit.');
    }
    bookEditing.session.putText(file.path, 'chapter', next);
    bookEditing.size = size;
    file.text = next;
    const value = FileSync.canonicalText(next);
    if (bookChapterEditor.value !== value) bookChapterEditor.value = value;
    scheduleBookHints();
    scheduleBookPreview();
    scheduleBookBinder();
    if (typeof scheduleBookWordCounts === 'function') scheduleBookWordCounts();
    if (bookChapterEditor.selectionStart !== selection.start || bookChapterEditor.selectionEnd !== selection.end) {
        bookChapterEditor.setSelectionRange(selection.start, selection.end);
    }
}

function recordBookChapterEdit(file, splice, next, selectionBefore, selectionAfter) {
    if (file.text === next) return;
    const previous = file.text.slice(splice.start, splice.end);
    const units = previous.length + splice.text.length;
    writeBookChapter(file, next, selectionAfter);
    const history = bookEditing;
    history.redo = [];
    history.undo.push({ splice, inverse: { start: splice.start, end: splice.start + splice.text.length, text: previous },
        selectionBefore, selectionAfter, units });
    history.undoUnits += units;
    while (history.undo.length > MAX_BOOK_UNDO || history.undoUnits > MAX_BOOK_UNDO_UNITS) {
        history.undoUnits -= history.undo.shift().units;
    }
}

function undoBookChapter(redo) {
    if (bookChapterEditor.readOnly) return;
    const history = bookEditing;
    const stack = redo ? history.redo : history.undo;
    const edit = stack.at(-1);
    if (!edit) return;
    const file = bookSourceFiles.get(bookSourceSelect.value);
    const next = Splice.apply(file.text, [redo ? edit.splice : edit.inverse]);
    try {
        writeBookChapter(file, next, redo ? edit.selectionAfter : edit.selectionBefore);
        stack.pop();
        if (redo) history.undo.push(edit);
        else history.redo.push(edit);
        history.undoUnits += redo ? edit.units : -edit.units;
    } catch (error) { setBookLibraryStatus(error.message); }
}

function applyBookTypingPlan(file, plan, selection) {
    const splice = { start: plan.from, end: plan.to, text: plan.insert };
    const next = Splice.apply(file.text, [splice]);
    const after = { start: FileSync.canonicalText(next.slice(0, plan.selStart)).length,
        end: FileSync.canonicalText(next.slice(0, plan.selEnd)).length };
    try { recordBookChapterEdit(file, splice, next, selection, after); }
    catch (error) { setBookLibraryStatus(error.message); }
}

bookEditBtn.addEventListener('click', async () => {
    const started = await runBookLibraryAction('Opening chapter editor…', startBookEditing);
    if (started) bookChapterEditor.focus();
});
bookFocusBtn.addEventListener('click', () => {
    setBookFocus(!bookWorkspace.classList.contains('book-focus'));
    bookChapterEditor.focus({ preventScroll: true });
});
bookSaveBtn.addEventListener('click', () => runBookLibraryAction('Saving locally…', saveBookChapter));
bookDoneBtn.addEventListener('click', async () => {
    if (await runBookLibraryAction('Saving locally…', finishBookEditing)) bookEditBtn.focus();
});

bookChapterEditor.addEventListener('beforeinput', (event) => {
    if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
        if (event.cancelable) {
            event.preventDefault();
            undoBookChapter(event.inputType === 'historyRedo');
        }
        return;
    }
    bookBeforeInput = selectedBookRange();
});

bookChapterEditor.addEventListener('input', (event) => {
    const before = bookBeforeInput;
    bookBeforeInput = null;
    if (!bookEditing || bookChapterEditor.readOnly) return;
    const file = bookSourceFiles.get(bookSourceSelect.value);
    const oldValue = FileSync.canonicalText(file.text);
    const newValue = bookChapterEditor.value;
    const after = selectedBookRange();
    try {
        const change = Splice.textareaChange(oldValue, newValue, before, after.end, event.inputType || '');
        if (!change) return;
        const range = Splice.fromTextarea(file.text, change.start, change.end);
        const newline = file.text.match(/\r?\n/)?.[0] || '\n';
        const splice = { ...range, text: change.text.replace(/\n/g, newline) };
        const next = Splice.apply(file.text, [splice]);
        if (FileSync.canonicalText(next) !== newValue) {
            throw new Error('This edit crosses incompatible line endings. The original chapter text is still open.');
        }
        recordBookChapterEdit(file, splice, next, before || { start: change.start, end: change.end }, after);
    } catch (error) {
        bookChapterEditor.value = oldValue;
        const position = before || after;
        bookChapterEditor.setSelectionRange(position.start, position.end);
        setBookLibraryStatus(error.message);
    }
});

bookWorkspace.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'Escape' && bookWorkspace.classList.contains('book-focus')) {
        event.preventDefault();
        event.stopPropagation();
        setBookFocus(false);
        bookChapterEditor.focus({ preventScroll: true });
        return;
    }
    if (event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey && event.target === bookChapterEditor &&
        !bookChapterEditor.readOnly) {
        const kind = { KeyN: 'note', KeyB: 'boneyard', KeyS: 'scene-break' }[event.code];
        if (!kind) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.repeat) return;
        const file = bookSourceFiles.get(bookSourceSelect.value);
        const selection = selectedBookRange();
        const range = Splice.fromTextarea(file.text, selection.start, selection.end);
        const plan = Prose.planTypingMark(file.text, range.start, range.end, kind);
        if (plan) applyBookTypingPlan(file, plan, selection);
        else setBookLibraryStatus(kind === 'scene-break' ? 'Place the cursor on an empty line to insert a scene break.'
            : 'Choose text that can be enclosed by this mark.');
        return;
    }
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === '/') return; // Help belongs to both workspaces.
    event.stopPropagation();
    if ((key === 'f' || key === 'h') && !bookWorkspace.classList.contains('book-focus') &&
        typeof setBookFindOpen === 'function') {
        event.preventDefault();
        setBookFindOpen(true, key === 'h');
        return;
    }
    if (key !== 's' && key !== 'z' && key !== 'y' && key !== 'b' && key !== 'i') return;
    if (!bookEditing) return;
    if (key === 's' && !event.shiftKey) {
        event.preventDefault();
        if (!event.repeat) runBookLibraryAction('Saving locally…', saveBookChapter);
        return;
    }
    if (event.target !== bookChapterEditor || bookChapterEditor.readOnly) return;
    if (key === 'z' || key === 'y') {
        event.preventDefault();
        undoBookChapter(key === 'y' || event.shiftKey);
        return;
    }
    if (event.shiftKey) return;
    event.preventDefault();
    if (event.repeat) return;
    const file = bookSourceFiles.get(bookSourceSelect.value);
    const selection = selectedBookRange();
    const range = Splice.fromTextarea(file.text, selection.start, selection.end);
    const kind = key === 'b' ? 'bold' : 'italic';
    const plan = Prose.planEmphasis(file.text, range.start, range.end, kind);
    if (!plan) { setBookLibraryStatus('Select unformatted chapter text on one line to add ' + kind + '.'); return; }
    applyBookTypingPlan(file, plan, selection);
});
