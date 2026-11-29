const fs = require('fs');
const path = require('path');

test('book-versions: makeRecord and due enforce revision, deletion, and 10-minute interval rules', () => {
    const book = { id: 'b1', title: 'Book', revision: 2, createdAt: 100, updatedAt: 200 };
    const rec = BookVersions.makeRecord(book, 'v1', 500, { name: '  Draft 1  ', note: '  Note  ' });
    assert.equal(rec.bookId, 'b1');
    assert.equal(rec.revision, 2);
    assert.equal(rec.name, 'Draft 1');
    assert.equal(rec.note, 'Note');

    assert.equal(BookVersions.due(book, null, 1000), true);
    assert.equal(BookVersions.due({ ...book, revision: 0 }, null, 1000), false);
    assert.equal(BookVersions.due({ ...book, deletedAt: 300 }, null, 1000), false);
    assert.equal(BookVersions.due(book, rec, 500 + BookVersions.AUTO_EVERY - 1), false);
    assert.equal(BookVersions.due({ ...book, revision: 3 }, rec, 500 + BookVersions.AUTO_EVERY - 1), false);
    assert.equal(BookVersions.due({ ...book, revision: 3 }, rec, 500 + BookVersions.AUTO_EVERY), true);
});

test('book-versions: prune keeps named snapshots forever and applies tiered retention to automatic snapshots', () => {
    const HOUR = 60 * 60 * 1000;
    const DAY = 24 * HOUR;
    const now = 100 * DAY;
    const list = [
        { id: 'named-old', bookId: 'b1', revision: 1, takenAt: now - 90 * DAY, name: 'Milestone' },
        { id: 'named-same-bucket', bookId: 'b1', revision: 2, takenAt: now - 40 * DAY + 500, name: 'Keep me' },
        { id: 'recent-1', bookId: 'b1', revision: 10, takenAt: now - 10 * 60 * 1000 },
        { id: 'recent-2', bookId: 'b1', revision: 11, takenAt: now - 20 * 60 * 1000 },
        { id: 'hour-keep', bookId: 'b1', revision: 9, takenAt: now - 3 * HOUR + 1000 },
        { id: 'hour-drop', bookId: 'b1', revision: 8, takenAt: now - 3 * HOUR },
        { id: 'day-keep', bookId: 'b1', revision: 7, takenAt: now - 5 * DAY + 1000 },
        { id: 'day-drop', bookId: 'b1', revision: 6, takenAt: now - 5 * DAY },
        { id: 'month-keep', bookId: 'b1', revision: 5, takenAt: now - 40 * DAY + 1000 },
        { id: 'month-drop', bookId: 'b1', revision: 4, takenAt: now - 40 * DAY }
    ];
    const dropped = BookVersions.prune(list, now);
    assert.ok(!dropped.includes('named-old') && !dropped.includes('named-same-bucket'));
    assert.ok(!dropped.includes('recent-1') && !dropped.includes('recent-2'));
    assert.ok(!dropped.includes('hour-keep') && dropped.includes('hour-drop'));
    assert.ok(!dropped.includes('day-keep') && dropped.includes('day-drop'));
    assert.ok(!dropped.includes('month-keep') && dropped.includes('month-drop'));
});

test('book-versions: compareChapterScenes detects unchanged, moved, modified, added, and removed scenes', () => {
    const base = [
        '# Chapter One',
        '',
        '= Arrival at the pier',
        'Mara walked along the silver planks.',
        '',
        '* * *',
        '= The locked cabin',
        'Dust covered the brass latch and the salt glass.',
        '',
        '* * *',
        '= Deleted scene',
        'This scene disappears later.'
    ].join('\n');

    const target = [
        '# Chapter One Revised',
        '',
        '= The locked cabin',
        'Dust covered the brass latch and the salt glass.',
        '',
        '* * *',
        '= Arrival at the pier',
        'Mara walked quickly along the silver planks.',
        '',
        '* * *',
        '= New ending',
        'A lantern answered from the breakwater.'
    ].join('\n');

    const diff = BookVersions.compareChapterScenes(base, target, '01.md');
    assert.equal(diff.titleChanged, true);
    assert.equal(diff.baseTitle, 'Chapter One');
    assert.equal(diff.targetTitle, 'Chapter One Revised');
    const statuses = diff.scenes.map((s) => s.status);
    assert.ok(statuses.includes('moved'), 'expected moved scene');
    assert.ok(statuses.includes('modified'), 'expected modified scene');
    assert.ok(statuses.includes('added'), 'expected added scene');
    assert.ok(statuses.includes('removed'), 'expected removed scene');
    const modified = diff.scenes.find((s) => s.status === 'modified');
    assert.ok(modified.hunks && modified.hunks.lines.some((l) => l.type === 'add'));
});

test('book-versions: compareBooks and planRestore produce valid multi-file intents and refuse no-op restores', () => {
    const currentSnapshot = {
        book: { id: 'b1', title: 'Salt', revision: 4, createdAt: 1, updatedAt: 500 },
        files: [
            { bookId: 'b1', path: 'book.txt', role: 'index', kind: 'text', text: 'Title: Salt\nAuthor: A\nLanguage: en\n\n01.md\n02.md\n', revision: 4, updatedAt: 500 },
            { bookId: 'b1', path: '01.md', role: 'chapter', kind: 'text', text: '# One\n\nEdited first.\n', revision: 4, updatedAt: 500 },
            { bookId: 'b1', path: '02.md', role: 'chapter', kind: 'text', text: '# Two\n\nNew second.\n', revision: 4, updatedAt: 500 }
        ]
    };
    const targetVersion = {
        version: { id: 'v1', bookId: 'b1', revision: 1, takenAt: 100, name: 'Before' },
        files: [
            { bookId: 'b1', versionId: 'v1', path: 'book.txt', role: 'index', kind: 'text', text: 'Title: Salt\nAuthor: A\nLanguage: en\n\n01.md\n' },
            { bookId: 'b1', versionId: 'v1', path: '01.md', role: 'chapter', kind: 'text', text: '# One\n\nOriginal first.\n' }
        ]
    };

    const plan = BookVersions.planRestore(currentSnapshot, targetVersion);
    assert.equal(plan.ok, true);
    assert.equal(plan.changes.length, 3);
    const intent = {
        id: 'intent-restore-1',
        bookId: 'b1',
        state: 'prepared',
        baseRevision: currentSnapshot.book.revision,
        createdAt: 600,
        changes: plan.changes
    };
    const valid = StoreSchema.validateIntent(intent);
    assert.equal(valid.ok, true, valid.message);

    const noop = BookVersions.planRestore(currentSnapshot, {
        version: { id: 'v2', bookId: 'b1', revision: 4, takenAt: 500 },
        files: currentSnapshot.files.map((f) => ({ bookId: f.bookId, versionId: 'v2', path: f.path, role: f.role, kind: f.kind, text: f.text }))
    });
    assert.equal(noop.ok, false);
    assert.equal(noop.code, 'restore-no-changes');
});

test('book-versions: pure module stays free of DOM, IndexedDB, Tauri, and Node APIs', () => {
    const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'book-versions.js'), 'utf8');
    ['window', 'document', 'indexedDB', 'localStorage', '__TAURI'].forEach((forbidden) => {
        assert.ok(!new RegExp('\\b' + forbidden + '\\b').test(code), 'src/book-versions.js must not reference ' + forbidden);
    });
    assert.ok(!/require\s*\(\s*['"](?:fs|path|node:)/.test(code), 'src/book-versions.js must not require Node built-ins');
});
