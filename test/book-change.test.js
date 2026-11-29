const fs = require('fs');
const path = require('path');

function sampleFiles() {
    return {
        'book.txt': 'Title: Salt Road\nAuthor: A. Writer\nLanguage: en\n\n' +
            'Part: One\n01-pier.md\n02-lantern.md\nPart: Two\n03-harbour.md\n',
        '01-pier.md': '# The Pier\n= Opening scene synopsis\n\nFirst paragraph.\n\n* * *\n= Second scene\n\nSecond paragraph.\n\n* * *\n\nThird paragraph.\n',
        '02-lantern.md': '# The Lantern\n\nLantern opening.\n',
        '03-harbour.md': '# The Harbour\n\nHarbour opening.\n',
        'research/notes.md': '# Ignored research\n'
    };
}

test('book-change: binder derives parts, chapters, scenes, unlisted files, and ignores research/', () => {
    const files = Object.assign(sampleFiles(), { '99-extra.md': '# Extra\n' });
    const model = BookChange.binder(files);
    assert.equal(model.type, 'binder');
    assert.equal(model.items.length, 5);
    assert.equal(model.items[0].type, 'part');
    assert.equal(model.items[0].title, 'One');
    assert.equal(model.items[1].type, 'chapter');
    assert.equal(model.items[1].title, 'The Pier');
    assert.equal(model.items[1].scenes.length, 3);
    assert.equal(model.items[1].scenes[0].label, 'Opening scene synopsis');
    assert.equal(model.items[1].scenes[1].label, 'Second scene');
    assert.equal(model.items[1].scenes[2].label, 'Scene 3');
    assert.equal(model.items[1].scenes[0].excerpt, 'First paragraph.');
    assert.deepEqual(model.unlisted, ['99-extra.md']);
    assert.equal(model.canReorderIndex, true);
    assert.ok(Object.isFrozen(model) && Object.isFrozen(model.items[1].scenes));
});

test('book-change: planIndexMove reorders chapters and parts while preserving metadata and CRLF/BOM', () => {
    const files = {
        'book.txt': '\uFEFFTitle: Salt Road\r\nAuthor: A. Writer\r\nLanguage: en\r\nCustom: Imprint = North\r\n\r\n' +
            'Part: One\r\n01-pier.md\r\n02-lantern.md\r\nPart: Two\r\n03-harbour.md\r\n'
    };
    const model = BookChange.binder(files);
    const moveChapterDown = BookChange.planIndexMove(files, model.items[1].id, 'down');
    assert.equal(moveChapterDown.ok, true);
    const afterChapterMove = BookChange.apply(files, moveChapterDown);
    assert.equal(
        afterChapterMove['book.txt'],
        '\uFEFFTitle: Salt Road\r\nAuthor: A. Writer\r\nLanguage: en\r\nCustom: Imprint = North\r\n\r\n' +
        'Part: One\r\n02-lantern.md\r\n01-pier.md\r\nPart: Two\r\n03-harbour.md\r\n'
    );
    const undoneChapter = BookChange.apply(afterChapterMove, BookChange.invert(moveChapterDown));
    assert.equal(undoneChapter['book.txt'], files['book.txt']);

    const movePartUp = BookChange.planIndexMove(files, model.items[3].id, 'up');
    assert.equal(movePartUp.ok, true);
    const afterPartMove = BookChange.apply(files, movePartUp);
    assert.equal(
        afterPartMove['book.txt'],
        '\uFEFFTitle: Salt Road\r\nAuthor: A. Writer\r\nLanguage: en\r\nCustom: Imprint = North\r\n\r\n' +
        'Part: Two\r\n03-harbour.md\r\nPart: One\r\n01-pier.md\r\n02-lantern.md\r\n'
    );
    assert.equal(BookChange.apply(afterPartMove, BookChange.invert(movePartUp))['book.txt'], files['book.txt']);
});

test('book-change: planSceneMove swaps scene 0 and scene 1 cleanly and leaves scene 2 untouched', () => {
    const files = sampleFiles();
    const plan = BookChange.planSceneMove(files, '01-pier.md', 1, '01-pier.md', 0);
    assert.equal(plan.ok, true);
    assert.equal(plan.changes.length, 1);
    const next = BookChange.apply(files, plan);
    assert.equal(
        next['01-pier.md'],
        '# The Pier\n= Second scene\n\nSecond paragraph.\n\n* * *\n= Opening scene synopsis\n\nFirst paragraph.\n\n* * *\n\nThird paragraph.\n'
    );
    const undone = BookChange.apply(next, BookChange.invert(plan));
    assert.equal(undone['01-pier.md'], files['01-pier.md']);
});

test('book-change: planSceneStep moves scenes across chapters with CRLF preservation and exact undo', () => {
    const files = {
        'book.txt': 'Title: Salt Road\nAuthor: A. Writer\nLanguage: en\n\n01-a.md\r\n02-b.md\n',
        '01-a.md': '# Alpha\r\n= First syn\r\n\r\nAlpha one.\r\n\r\n* * *\r\n\r\nAlpha two.\r\n',
        '02-b.md': '# Beta\n\nBeta one.\n'
    };
    const planDown = BookChange.planSceneStep(files, '01-a.md', 1, 'down');
    assert.equal(planDown.ok, true);
    assert.equal(planDown.changes.length, 2);
    const moved = BookChange.apply(files, planDown);
    assert.equal(moved['01-a.md'], '# Alpha\r\n= First syn\r\n\r\nAlpha one.\r\n');
    assert.equal(moved['02-b.md'], '# Beta\n\nAlpha two.\n\n* * *\n\nBeta one.\n');

    const undone = BookChange.apply(moved, BookChange.invert(planDown));
    assert.equal(undone['01-a.md'], files['01-a.md']);
    assert.equal(undone['02-b.md'], files['02-b.md']);

    const planUp = BookChange.planSceneStep(moved, '02-b.md', 0, 'up');
    assert.equal(planUp.ok, true);
    const back = BookChange.apply(moved, planUp);
    assert.equal(back['02-b.md'], '# Beta\n\nBeta one.\n');
    assert.equal(back['01-a.md'], '# Alpha\r\n= First syn\r\n\r\nAlpha one.\r\n\r\n* * *\r\n\r\nAlpha two.\r\n');
});

test('book-change: cross-chapter move out of single-scene chapter and into empty chapter', () => {
    const files = {
        'book.txt': 'Title: T\nAuthor: A\nLanguage: en\n\na.md\nb.md\n',
        'a.md': '# Alpha\n\nOnly scene.\n',
        'b.md': '# Beta\n'
    };
    const plan = BookChange.planSceneStep(files, 'a.md', 0, 'down');
    assert.equal(plan.ok, true);
    const next = BookChange.apply(files, plan);
    assert.equal(next['a.md'], '# Alpha\n');
    assert.equal(next['b.md'], '# Beta\n\nOnly scene.\n');
    assert.deepEqual(BookChange.apply(next, BookChange.invert(plan)), files);
});

test('book-change: refuses straddling marks, missing titles, unclosed private marks, and stale apply', () => {
    const straddle = {
        'book.txt': 'Title: T\nAuthor: A\nLanguage: en\n\na.md\n',
        'a.md': '# Alpha\n\n[[note across\n]] * * *\n\nNext.\n'
    };
    assert.equal(BookChange.planSceneMove(straddle, 'a.md', 0, 'a.md', 1).code, 'scene-move-straddling-mark');

    const unclosed = {
        'book.txt': 'Title: T\nAuthor: A\nLanguage: en\n\na.md\n',
        'a.md': '# Alpha\n\n[[unclosed\n\n* * *\n\nNext.\n'
    };
    assert.equal(BookChange.planSceneMove(unclosed, 'a.md', 0, 'a.md', 1).code, 'scene-move-chapter-invalid');

    const files = sampleFiles();
    const plan = BookChange.planSceneMove(files, '01-pier.md', 1, '01-pier.md', 0);
    const staleFiles = Object.assign({}, files, { '01-pier.md': files['01-pier.md'] + '\nEdited.\n' });
    let staleErr = null;
    try { BookChange.apply(staleFiles, plan); } catch (err) { staleErr = err; }
    assert.ok(staleErr && staleErr.code === 'book-change-stale', 'expected book-change-stale');
});

test('book-change: scene excerpt includes printable text and omits private notes and boneyards', () => {
    const files = {
        'book.txt': 'Title: T\nAuthor: A\nLanguage: en\n\na.md\n',
        'a.md': '# Alpha\n\nVisible *text* [[secret note]] /* cut text */ here.\n'
    };
    const model = BookChange.binder(files);
    const excerpt = model.items[0].scenes[0].excerpt;
    assert.includes(excerpt, 'Visible text');
    assert.includes(excerpt, 'here.');
    assert.excludes(excerpt, 'secret note');
    assert.excludes(excerpt, 'cut text');
});

test('book-change: findInBook searches ordered chapters only and planReplace is range-checked and undoable', () => {
    const files = {
        'book.txt': 'Title: Salt\nAuthor: A. Writer\nLanguage: en\n\n02-b.md\r\n01-a.md\n',
        '01-a.md': '# Alpha\n\nSalt on the pier, salt in the air.\n',
        '02-b.md': '# Beta\r\n\r\nSalt on the lantern.\r\n',
        'unlisted.md': '# Unlisted\n\nSalt unlisted.\n',
        'research/notes.md': 'Salt research.\n'
    };
    const found = BookChange.findInBook(files, 'Salt', { caseSensitive: true });
    assert.equal(found.total, 2);
    assert.deepEqual(found.chapters.map((c) => c.path), ['02-b.md', '01-a.md']);

    const insensitive = BookChange.findInBook(files, 'salt', { caseSensitive: false });
    assert.equal(insensitive.total, 3);

    const reviewed = [];
    insensitive.chapters.forEach((c) => c.matches.forEach((m) => reviewed.push({
        path: m.path, start: m.start, end: m.end, expected: m.hit
    })));
    const plan = BookChange.planReplace(files, 'salt', 'brine\nline', { matches: reviewed });
    assert.equal(plan.ok, true);
    assert.equal(plan.count, 3);
    const replaced = BookChange.apply(files, plan);
    assert.includes(replaced['02-b.md'], 'brine\r\nline on the lantern.\r\n');
    assert.includes(replaced['01-a.md'], 'brine\nline on the pier, brine\nline in the air.\n');
    assert.equal(replaced['unlisted.md'], files['unlisted.md']);
    assert.equal(replaced['research/notes.md'], files['research/notes.md']);

    const undone = BookChange.apply(replaced, BookChange.invert(plan));
    assert.deepEqual(undone, files);

    const stale = Object.assign({}, files, { '01-a.md': files['01-a.md'].replace('Salt', 'Sand') });
    assert.equal(BookChange.planReplace(stale, 'salt', 'brine', { matches: reviewed }).code, 'replace-range-stale');
});

test('book-change: pure module stays free of DOM, IndexedDB, Tauri, and Node APIs', () => {
    const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'book-change.js'), 'utf8');
    ['window', 'document', 'indexedDB', 'localStorage', '__TAURI'].forEach((forbidden) => {
        assert.ok(!new RegExp('\\b' + forbidden + '\\b').test(code), 'src/book-change.js must not reference ' + forbidden);
    });
    assert.ok(!/require\s*\(\s*['"](?:fs|path|node:)/.test(code), 'src/book-change.js must not require Node built-ins');
});
