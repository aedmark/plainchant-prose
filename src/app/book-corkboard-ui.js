const bookCorkboardBtn = document.getElementById('bookCorkboardBtn');
const bookCorkboard = document.getElementById('bookCorkboard');
const bookCorkboardSummary = document.getElementById('bookCorkboardSummary');
const bookCorkboardUndoBtn = document.getElementById('bookCorkboardUndoBtn');
const bookCorkboardRedoBtn = document.getElementById('bookCorkboardRedoBtn');
const bookCorkboardGroups = document.getElementById('bookCorkboardGroups');

let bookCorkboardEnabled = false;
let bookCorkboardDrag = null;

function updateBookCorkboardHistoryControls() {
    const busy = bookLibraryBusy || !bookLibraryConnection;
    const lastUndo = bookBinderUndo.at(-1);
    const lastRedo = bookBinderRedo.at(-1);
    bookCorkboardUndoBtn.disabled = busy || !lastUndo;
    bookCorkboardRedoBtn.disabled = busy || !lastRedo;
    bookCorkboardUndoBtn.setAttribute('aria-label', lastUndo ? 'Undo ' + lastUndo.label : 'Undo move');
    bookCorkboardRedoBtn.setAttribute('aria-label', lastRedo ? 'Redo ' + lastRedo.label : 'Redo move');
    for (const btn of bookCorkboardGroups.querySelectorAll('button')) {
        btn.disabled = busy || btn.dataset.corkboardDisabled === '1';
    }
}

function updateBookCorkboard() {
    const available = bookSourceFiles.size > 0 && !bookWorkspace.classList.contains('book-focus');
    const visible = available && bookCorkboardEnabled;
    bookCorkboardBtn.hidden = !available;
    bookCorkboardBtn.setAttribute('aria-pressed', String(visible));
    bookCorkboard.hidden = !visible;
    bookChapterSurfaces.hidden = visible;
    if (visible) renderBookCorkboard();
    else updateBookCorkboardHistoryControls();
}

function clearCorkboardDropTargets() {
    for (const el of bookCorkboardGroups.querySelectorAll('.book-corkboard-drop-target')) {
        el.classList.remove('book-corkboard-drop-target');
    }
}

function corkboardDropMove(targetPath, targetSceneIndex) {
    const drag = bookCorkboardDrag;
    bookCorkboardDrag = null;
    clearCorkboardDropTargets();
    if (!drag || bookLibraryBusy || !bookLibraryConnection) return;
    if (drag.path === targetPath && drag.sceneIndex === targetSceneIndex) return;
    const plan = BookChange.planSceneMove(bookBinderFileMap(), drag.path, drag.sceneIndex, targetPath, targetSceneIndex);
    commitBookBinderPlan(plan, true, plan.label);
}

function renderBookCorkboard() {
    bookCorkboardGroups.replaceChildren();
    updateBookCorkboardHistoryControls();
    if (bookCorkboard.hidden) return;
    const model = BookChange.binder(bookBinderFileMap());
    const orderedChapters = model.items.filter((i) => i.type === 'chapter' && i.valid && i.indexed && !i.missing);
    const totalScenes = orderedChapters.reduce((sum, ch) => sum + ch.scenes.length, 0);
    bookCorkboardSummary.textContent = orderedChapters.length + ' chapters, ' + totalScenes + ' scenes';

    let currentPartTitle = null;
    model.items.forEach((item) => {
        if (item.type === 'part') {
            currentPartTitle = item.title || 'Untitled part';
            const partHeading = document.createElement('h3');
            partHeading.className = 'book-corkboard-part';
            partHeading.textContent = 'Part: ' + currentPartTitle;
            bookCorkboardGroups.append(partHeading);
            return;
        }
        const chapPos = orderedChapters.findIndex((c) => c.path === item.path);
        const section = document.createElement('section');
        section.className = 'book-corkboard-chapter';
        section.dataset.path = item.path;
        const heading = document.createElement('h4');
        heading.textContent = item.title || item.path;
        section.append(heading);

        if (item.missing || !item.valid || !item.indexed) {
            const note = document.createElement('p');
            note.className = 'book-corkboard-missing';
            note.textContent = item.missing ? 'Chapter file is missing.' : 'Chapter entry is invalid.';
            section.append(note);
            bookCorkboardGroups.append(section);
            return;
        }

        const grid = document.createElement('ul');
        grid.className = 'book-corkboard-grid';
        grid.setAttribute('aria-label', (item.title || item.path) + ' scenes');
        grid.addEventListener('dragover', (event) => {
            if (!bookCorkboardDrag) return;
            event.preventDefault();
            grid.classList.add('book-corkboard-drop-target');
        });
        grid.addEventListener('dragleave', (event) => {
            if (!grid.contains(event.relatedTarget)) grid.classList.remove('book-corkboard-drop-target');
        });
        grid.addEventListener('drop', (event) => {
            if (event.target.closest('.book-corkboard-card')) return;
            event.preventDefault();
            corkboardDropMove(item.path, item.scenes.length);
        });

        item.scenes.forEach((scene) => {
            const card = document.createElement('li');
            card.className = 'book-corkboard-card';
            card.draggable = true;
            card.tabIndex = 0;
            card.dataset.path = item.path;
            card.dataset.sceneIndex = String(scene.index);
            card.setAttribute('aria-label', (item.title || item.path) + ', Scene ' + (scene.index + 1) +
                (scene.synopsis ? ': ' + scene.synopsis : ', no synopsis'));

            const head = document.createElement('div');
            head.className = 'book-corkboard-card-head';
            const badge = document.createElement('span');
            badge.className = 'book-corkboard-scene-num';
            badge.textContent = 'Scene ' + (scene.index + 1);
            const openBtn = document.createElement('button');
            openBtn.type = 'button';
            openBtn.className = 'book-button book-corkboard-open';
            openBtn.textContent = 'Open';
            openBtn.setAttribute('aria-label', 'Open ' + (item.title || item.path) + ', Scene ' + (scene.index + 1));
            openBtn.addEventListener('click', () => {
                bookCorkboardEnabled = false;
                updateBookCorkboard();
                jumpToBookScene(item.path, scene);
            });
            head.append(badge, openBtn);
            card.append(head);

            if (scene.synopsis) {
                const syn = document.createElement('p');
                syn.className = 'book-corkboard-synopsis';
                syn.textContent = scene.synopsis;
                card.append(syn);
            } else {
                const missing = document.createElement('p');
                missing.className = 'book-corkboard-missing';
                missing.textContent = 'No synopsis';
                card.append(missing);
            }
            if (scene.excerpt) {
                const excerpt = document.createElement('p');
                excerpt.className = 'book-corkboard-excerpt';
                excerpt.textContent = scene.excerpt;
                card.append(excerpt);
            }

            const actions = document.createElement('div');
            actions.className = 'book-corkboard-card-actions';
            const canUp = scene.index > 0 || chapPos > 0;
            const canDown = scene.index + 1 < item.scenes.length || (chapPos !== -1 && chapPos + 1 < orderedChapters.length);
            const earlierBtn = document.createElement('button');
            earlierBtn.type = 'button';
            earlierBtn.className = 'book-button book-binder-move';
            earlierBtn.textContent = '\u2190';
            earlierBtn.title = 'Move Scene ' + (scene.index + 1) + ' earlier';
            earlierBtn.setAttribute('aria-label', earlierBtn.title);
            if (!canUp) earlierBtn.dataset.corkboardDisabled = '1';
            earlierBtn.addEventListener('click', () => moveBookSceneStep(item.path, scene.index, 'up'));

            const laterBtn = document.createElement('button');
            laterBtn.type = 'button';
            laterBtn.className = 'book-button book-binder-move';
            laterBtn.textContent = '\u2192';
            laterBtn.title = 'Move Scene ' + (scene.index + 1) + ' later';
            laterBtn.setAttribute('aria-label', laterBtn.title);
            if (!canDown) laterBtn.dataset.corkboardDisabled = '1';
            laterBtn.addEventListener('click', () => moveBookSceneStep(item.path, scene.index, 'down'));

            actions.append(earlierBtn, laterBtn);
            card.append(actions);

            card.addEventListener('dragstart', (event) => {
                bookCorkboardDrag = { path: item.path, sceneIndex: scene.index };
                if (event.dataTransfer) {
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', item.path + ':' + scene.index);
                }
            });
            card.addEventListener('dragover', (event) => {
                if (!bookCorkboardDrag) return;
                event.preventDefault();
                card.classList.add('book-corkboard-drop-target');
            });
            card.addEventListener('dragleave', () => card.classList.remove('book-corkboard-drop-target'));
            card.addEventListener('drop', (event) => {
                event.preventDefault();
                event.stopPropagation();
                corkboardDropMove(item.path, scene.index);
            });
            card.addEventListener('dragend', () => {
                bookCorkboardDrag = null;
                clearCorkboardDropTargets();
            });

            grid.append(card);
        });
        section.append(grid);
        bookCorkboardGroups.append(section);
    });
    updateBookCorkboardHistoryControls();
}

bookCorkboardBtn.addEventListener('click', () => {
    bookCorkboardEnabled = !bookCorkboardEnabled;
    updateBookCorkboard();
});
bookCorkboardUndoBtn.addEventListener('click', () => undoBookBinderMove(false));
bookCorkboardRedoBtn.addEventListener('click', () => undoBookBinderMove(true));
bookCorkboard.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
        const dir = { ArrowLeft: 'up', ArrowUp: 'up', ArrowRight: 'down', ArrowDown: 'down' }[event.key];
        if (!dir) return;
        const card = event.target.closest('.book-corkboard-card[data-path]');
        if (!card) return;
        event.preventDefault();
        event.stopPropagation();
        moveBookSceneStep(card.dataset.path, Number(card.dataset.sceneIndex), dir);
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
