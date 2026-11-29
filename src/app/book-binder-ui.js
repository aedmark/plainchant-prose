const bookBinder = document.getElementById('bookBinder');
const bookBinderList = document.getElementById('bookBinderList');
const bookBinderProblems = document.getElementById('bookBinderProblems');
const bookBinderStatus = document.getElementById('bookBinderStatus');
const bookBinderUndoBtn = document.getElementById('bookBinderUndoBtn');
const bookBinderRedoBtn = document.getElementById('bookBinderRedoBtn');

let bookBinderUndo = [];
let bookBinderRedo = [];
let bookBinderTimer = 0;

function resetBookBinderHistory() {
    bookBinderUndo = [];
    bookBinderRedo = [];
    updateBookBinderHistoryControls();
    if (typeof updateBookCorkboard === 'function') updateBookCorkboard();
    if (typeof updateBookFind === 'function') updateBookFind();
    if (typeof refreshBookHandoffStatus === 'function') refreshBookHandoffStatus();
    if (typeof refreshBookWordCounts === 'function') refreshBookWordCounts();
}

function updateBookBinderHistoryControls() {
    const busy = bookLibraryBusy || !bookLibraryConnection;
    const lastUndo = bookBinderUndo.at(-1);
    const lastRedo = bookBinderRedo.at(-1);
    bookBinderUndoBtn.disabled = busy || !lastUndo;
    bookBinderRedoBtn.disabled = busy || !lastRedo;
    bookBinderUndoBtn.setAttribute('aria-label', lastUndo ? 'Undo ' + lastUndo.label : 'Undo move');
    bookBinderRedoBtn.setAttribute('aria-label', lastRedo ? 'Redo ' + lastRedo.label : 'Redo move');
    for (const btn of bookBinderList.querySelectorAll('button')) {
        btn.disabled = busy || btn.dataset.binderDisabled === '1';
    }
    if (typeof updateBookCorkboardHistoryControls === 'function') updateBookCorkboardHistoryControls();
}

function bookBinderFileMap() {
    const map = {};
    for (const [path, file] of bookSourceFiles.entries()) {
        if (file && file.kind === 'text') map[path] = file.text;
    }
    return map;
}

function announceBookBinder(message) {
    bookBinderStatus.textContent = '';
    requestAnimationFrame(() => { bookBinderStatus.textContent = message; });
}

function binderControlButton(text, title, disabled, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'book-button book-binder-move';
    btn.textContent = text;
    btn.title = title;
    btn.setAttribute('aria-label', title);
    if (disabled) btn.dataset.binderDisabled = '1';
    btn.disabled = disabled || bookLibraryBusy || !bookLibraryConnection;
    btn.addEventListener('click', (event) => { event.stopPropagation(); onClick(); });
    return btn;
}

function renderBookBinder() {
    clearTimeout(bookBinderTimer);
    bookBinderTimer = 0;
    bookBinderList.replaceChildren();
    bookBinderProblems.replaceChildren();
    bookBinderProblems.hidden = true;
    updateBookBinderHistoryControls();
    if (!bookSourceFiles.size) {
        bookBinder.hidden = true;
        return;
    }
    bookBinder.hidden = false;
    const model = BookChange.binder(bookBinderFileMap());
    const activePath = bookSourceSelect.value;

    const indexProblems = model.diagnostics.filter((d) => d.path === 'book.txt');
    if (indexProblems.length) {
        bookBinderProblems.hidden = false;
        for (const prob of indexProblems.slice(0, 4)) {
            const p = document.createElement('p');
            p.textContent = 'book.txt: ' + prob.code;
            bookBinderProblems.append(p);
        }
    }

    if (bookSourceFiles.has('book.txt')) {
        const li = document.createElement('li');
        li.className = 'book-binder-row book-binder-index';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'book-binder-select';
        btn.textContent = 'Book index (book.txt)';
        if (activePath === 'book.txt') btn.setAttribute('aria-current', 'true');
        btn.addEventListener('click', () => selectBookSource('book.txt'));
        li.append(btn);
        bookBinderList.append(li);
    }

    const orderedChapters = model.items.filter((i) => i.type === 'chapter' && i.valid && i.indexed && !i.missing);
    model.items.forEach((item, itemIdx) => {
        if (item.type === 'part') {
            const li = document.createElement('li');
            li.className = 'book-binder-row book-binder-part';
            li.dataset.binderKind = 'part';
            li.dataset.binderId = item.id;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'book-binder-select';
            btn.textContent = item.title ? 'Part: ' + item.title : 'Part (untitled)';
            btn.addEventListener('click', () => selectBookSource('book.txt'));
            const actions = document.createElement('span');
            actions.className = 'book-binder-actions';
            const canUp = model.canReorderIndex && itemIdx > 0;
            let blockEnd = itemIdx + 1;
            while (blockEnd < model.items.length && model.items[blockEnd].type !== 'part') blockEnd++;
            const canDown = model.canReorderIndex && blockEnd < model.items.length;
            actions.append(
                binderControlButton('\u2191', 'Move part ' + (item.title || '') + ' up', !canUp, () => moveBookIndexItem(item.id, 'up')),
                binderControlButton('\u2193', 'Move part ' + (item.title || '') + ' down', !canDown, () => moveBookIndexItem(item.id, 'down'))
            );
            li.append(btn, actions);
            bookBinderList.append(li);
            return;
        }

        const li = document.createElement('li');
        li.className = 'book-binder-row book-binder-chapter';
        li.dataset.binderKind = 'chapter';
        li.dataset.binderId = item.id;
        li.dataset.path = item.path;
        const rowTop = document.createElement('div');
        rowTop.className = 'book-binder-row-main';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'book-binder-select';
        btn.textContent = item.title || item.path;
        if (activePath === item.path) btn.setAttribute('aria-current', 'true');
        if (!bookSourceFiles.has(item.path)) btn.dataset.binderDisabled = '1';
        btn.disabled = !bookSourceFiles.has(item.path);
        btn.addEventListener('click', () => selectBookSource(item.path));
        const actions = document.createElement('span');
        actions.className = 'book-binder-actions';
        actions.append(
            binderControlButton('\u2191', 'Move chapter ' + item.title + ' up', !model.canReorderIndex || itemIdx === 0, () => moveBookIndexItem(item.id, 'up')),
            binderControlButton('\u2193', 'Move chapter ' + item.title + ' down', !model.canReorderIndex || itemIdx === model.items.length - 1, () => moveBookIndexItem(item.id, 'down'))
        );
        rowTop.append(btn, actions);
        li.append(rowTop);

        if (item.scenes.length) {
            const chapPos = orderedChapters.findIndex((c) => c.path === item.path);
            const scenesUl = document.createElement('ul');
            scenesUl.className = 'book-binder-scenes';
            item.scenes.forEach((scene) => {
                const sli = document.createElement('li');
                sli.className = 'book-binder-row book-binder-scene';
                sli.dataset.binderKind = 'scene';
                sli.dataset.path = item.path;
                sli.dataset.sceneIndex = String(scene.index);
                const sbtn = document.createElement('button');
                sbtn.type = 'button';
                sbtn.className = 'book-binder-select';
                sbtn.textContent = scene.label;
                sbtn.addEventListener('click', () => jumpToBookScene(item.path, scene));
                const sactions = document.createElement('span');
                sactions.className = 'book-binder-actions';
                const canSceneUp = scene.index > 0 || chapPos > 0;
                const canSceneDown = scene.index + 1 < item.scenes.length || (chapPos !== -1 && chapPos + 1 < orderedChapters.length);
                sactions.append(
                    binderControlButton('\u2191', 'Move ' + scene.label + ' up', !canSceneUp, () => moveBookSceneStep(item.path, scene.index, 'up')),
                    binderControlButton('\u2193', 'Move ' + scene.label + ' down', !canSceneDown, () => moveBookSceneStep(item.path, scene.index, 'down'))
                );
                sli.append(sbtn, sactions);
                scenesUl.append(sli);
            });
            li.append(scenesUl);
        }
        bookBinderList.append(li);
    });

    if (model.unlisted.length) {
        const header = document.createElement('li');
        header.className = 'book-binder-unlisted-label';
        header.textContent = 'Unlisted chapters';
        bookBinderList.append(header);
        for (const path of model.unlisted) {
            const li = document.createElement('li');
            li.className = 'book-binder-row book-binder-chapter';
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'book-binder-select';
            btn.textContent = path;
            if (activePath === path) btn.setAttribute('aria-current', 'true');
            btn.addEventListener('click', () => selectBookSource(path));
            li.append(btn);
            bookBinderList.append(li);
        }
    }
    updateBookBinderHistoryControls();
    if (typeof updateBookCorkboard === 'function') updateBookCorkboard();
    if (typeof updateBookFind === 'function') updateBookFind();
    if (typeof refreshBookHandoffStatus === 'function') refreshBookHandoffStatus();
    if (typeof refreshBookWordCounts === 'function') refreshBookWordCounts();
}

function selectBookSource(path, sceneRangeStart) {
    if (!bookSourceFiles.has(path)) return;
    if (bookSourceSelect.value !== path) {
        bookSourceSelect.value = path;
        showBookSource();
        updateBookLibraryControls();
    }
    if (Number.isInteger(sceneRangeStart) && bookEditing && !bookChapterEditor.hidden && !bookChapterEditor.readOnly) {
        const file = bookSourceFiles.get(path);
        const offset = FileSync.canonicalText(file.text.slice(0, sceneRangeStart)).length;
        bookChapterEditor.focus();
        bookChapterEditor.setSelectionRange(offset, offset);
    }
}

function jumpToBookScene(path, scene) {
    const start = scene.breakRange ? scene.breakRange.start : scene.range.start;
    selectBookSource(path, start);
}

function scheduleBookBinder() {
    clearTimeout(bookBinderTimer);
    bookBinderTimer = setTimeout(() => { bookBinderTimer = 0; renderBookBinder(); }, 180);
}

async function applyBookStructuralPlan(db, plan) {
    const bookId = bookLibrarySelect.value;
    if (bookEditing) {
        const res = await bookEditing.session.applyChange(plan);
        const touchedActive = plan.changes.some((c) => c.path === bookSourceSelect.value);
        bookEditing.size = res.files.reduce((total, f) => total + StoreSchema.fileSize(f), 0);
        if (touchedActive) {
            bookEditing.undo = [];
            bookEditing.redo = [];
            bookEditing.undoUnits = 0;
        }
        const preferred = (plan.focus && plan.focus.path && res.files.some((f) => f.path === plan.focus.path))
            ? plan.focus.path : bookSourceSelect.value;
        showBookSnapshot({ book: res.book, files: res.files }, preferred);
        return;
    }
    const release = await claimBookEditLock(bookId);
    let session = null;
    try {
        session = ProsePersistence.create({ db, bookId });
        const state = await session.open();
        if (!canEditBookState(state)) throw new Error(bookEditStatus(state));
        const res = await session.applyChange(plan);
        const preferred = (plan.focus && plan.focus.path && res.files.some((f) => f.path === plan.focus.path))
            ? plan.focus.path : bookSourceSelect.value;
        showBookSnapshot({ book: res.book, files: res.files }, preferred);
    } finally {
        if (session) session.dispose();
        await release();
    }
}

function restoreBinderFocus(focus) {
    if (!focus) return;
    if (typeof bookCorkboard !== 'undefined' && !bookCorkboard.hidden && focus.type === 'scene' &&
        focus.path != null && Number.isInteger(focus.sceneIndex)) {
        const card = bookCorkboardGroups.querySelector('.book-corkboard-card[data-path="' + CSS.escape(focus.path) +
            '"][data-scene-index="' + focus.sceneIndex + '"]');
        if (card) { card.focus(); return; }
    }
    let selector = null;
    if (focus.type === 'scene' && focus.path != null && Number.isInteger(focus.sceneIndex)) {
        selector = '[data-binder-kind="scene"][data-path="' + CSS.escape(focus.path) + '"][data-scene-index="' + focus.sceneIndex + '"] .book-binder-select';
    } else if (focus.type === 'chapter' && focus.path) {
        selector = '[data-binder-kind="chapter"][data-path="' + CSS.escape(focus.path) + '"] .book-binder-select';
    }
    const target = selector ? bookBinderList.querySelector(selector) : null;
    if (target) target.focus();
}

async function commitBookBinderPlan(plan, recordHistory, announcement) {
    if (!plan || !plan.ok) {
        setBookLibraryStatus((plan && plan.message) || 'This move could not be planned.');
        return false;
    }
    const ok = await runBookLibraryAction('Updating book structure…', async (db) => {
        await applyBookStructuralPlan(db, plan);
        if (recordHistory) {
            bookBinderUndo.push({ forward: plan, inverse: BookChange.invert(plan), label: plan.label });
            bookBinderRedo = [];
        }
        return 'Saved locally';
    });
    if (ok) {
        updateBookBinderHistoryControls();
        restoreBinderFocus(plan.focus);
        announceBookBinder(announcement || plan.label);
        if (typeof recordBookDailyProgress === 'function') await recordBookDailyProgress();
        if (typeof maybeTakeAutoBookVersion === 'function' && bookLibraryConnection && bookLibrarySelect.value) {
            await maybeTakeAutoBookVersion(bookLibraryConnection, bookLibrarySelect.value);
        }
    }
    return ok;
}

function moveBookIndexItem(itemId, direction) {
    const plan = BookChange.planIndexMove(bookBinderFileMap(), itemId, direction);
    return commitBookBinderPlan(plan, true, plan.label);
}

function moveBookSceneStep(path, sceneIndex, direction) {
    const plan = BookChange.planSceneStep(bookBinderFileMap(), path, sceneIndex, direction);
    return commitBookBinderPlan(plan, true, plan.label);
}

async function undoBookBinderMove(redo) {
    const stack = redo ? bookBinderRedo : bookBinderUndo;
    const entry = stack.at(-1);
    if (!entry) return false;
    const plan = redo ? entry.forward : entry.inverse;
    const label = (redo ? 'Redid ' : 'Undid ') + entry.label;
    const ok = await commitBookBinderPlan(plan, false, label);
    if (ok) {
        stack.pop();
        if (redo) bookBinderUndo.push(entry);
        else bookBinderRedo.push(entry);
        updateBookBinderHistoryControls();
    }
    return ok;
}

bookBinderUndoBtn.addEventListener('click', () => undoBookBinderMove(false));
bookBinderRedoBtn.addEventListener('click', () => undoBookBinderMove(true));
bookBinder.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey &&
        (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        const row = event.target.closest('.book-binder-row[data-binder-kind]');
        if (!row) return;
        event.preventDefault();
        event.stopPropagation();
        const dir = event.key === 'ArrowUp' ? 'up' : 'down';
        if (row.dataset.binderKind === 'scene') {
            moveBookSceneStep(row.dataset.path, Number(row.dataset.sceneIndex), dir);
        } else if (row.dataset.binderId) {
            moveBookIndexItem(row.dataset.binderId, dir);
        }
        return;
    }
    if ((event.ctrlKey || event.metaKey) && !event.altKey) {
        const key = event.key.toLowerCase();
        if (key === 'z' || key === 'y') {
            event.preventDefault();
            event.stopPropagation();
            undoBookBinderMove(key === 'y' || event.shiftKey);
        }
    }
});
