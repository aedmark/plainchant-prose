const fs = require('fs');
const path = require('path');

test('stats: word boundary rule handles contractions, hyphens, dashes, Unicode, and punctuation', () => {
    assert.equal(Stats.countWords("Mara's low-tide lantern"), 3);
    assert.equal(Stats.countWords("don\u2019t stop"), 2);
    assert.equal(Stats.countWords('word\u2014word and word--word'), 5);
    assert.equal(Stats.countWords('caf\u00e9 na\u00efve 42'), 3);
    assert.equal(Stats.countWords('--- ... !? \'"'), 0);
    assert.equal(Stats.countWords(''), 0);
});

test('stats: countChapter counts printable text only and excludes notes, boneyards, synopses, and markers', () => {
    const source = [
        '# The Harbour',
        '= Synopsis words excluded',
        '',
        'One *two* **three** four.[^n1]',
        '',
        '* * *',
        '',
        '> Five six.',
        '',
        '[[Author note excluded]] /* Boneyard excluded */ Seven.',
        '',
        '[^n1]: Footnote definition words.'
    ].join('\n');

    const res = Stats.countChapter(source, '01.md');
    assert.equal(res.titleWords, 2);
    assert.equal(res.scenes.length, 2);
    assert.equal(res.scenes[0].words, 4);
    assert.equal(res.scenes[1].words, 3);
    assert.equal(res.words, 9);
    assert.equal(res.words, res.titleWords + res.scenes.reduce((s, x) => s + x.words, 0));
    assert.equal(res.footnoteWords, 3);
});

test('stats: countSelection measures printable words inside UTF-16 ranges', () => {
    const source = '# Title\n\nFirst *second* [[hidden note]] third.\n';
    assert.equal(Stats.countSelection(source, 0, source.length), Stats.countChapter(source).words);

    const start = source.indexOf('First');
    const end = source.indexOf('third.') + 'third.'.length;
    assert.equal(Stats.countSelection(source, start, end), 3);

    const noteStart = source.indexOf('[[hidden');
    const noteEnd = source.indexOf('note]]') + 'note]]'.length;
    assert.equal(Stats.countSelection(source, noteStart, noteEnd), 0);

    const partialStart = source.indexOf('second');
    const partialEnd = partialStart + 'second'.length;
    assert.equal(Stats.countSelection(source, partialStart, partialEnd), 1);
});

test('stats: countBook sums ordered chapters and ignores book.txt, unlisted, and research/', () => {
    const files = {
        'book.txt': 'Title: Salt\nAuthor: A. Writer\nLanguage: en\n\n01.md\n02.md\n',
        '01.md': '# One\n\nAlpha beta.\n',
        '02.md': '# Two\n\nGamma.\n',
        'unlisted.md': '# Unlisted\n\nShould not count.\n',
        'research/notes.md': '# Research\n\nIgnored words.\n'
    };
    const book = Stats.countBook(files);
    assert.equal(book.chapterCount, 2);
    assert.equal(book.sceneCount, 2);
    assert.equal(book.words, 5);
});

test('stats: pure module stays free of DOM, IndexedDB, Tauri, and Node APIs', () => {
    const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'stats.js'), 'utf8');
    ['window', 'document', 'indexedDB', 'localStorage', '__TAURI'].forEach((forbidden) => {
        assert.ok(!new RegExp('\\b' + forbidden + '\\b').test(code), 'src/stats.js must not reference ' + forbidden);
    });
    assert.ok(!/require\s*\(\s*['"](?:fs|path|node:)/.test(code), 'src/stats.js must not require Node built-ins');
});

test('stats: localDateKey and normalizeTargetRecord handle corrupt, legacy, and bounded daily records safely', () => {
    const d = new Date(2026, 10, 28, 15, 30, 0);
    assert.equal(Stats.localDateKey(d), '2026-11-28');
    assert.equal(Stats.localDateKey(d.getTime()), '2026-11-28');
    assert.equal(Stats.localDateKey('2026-11-28'), null);
    assert.equal(Stats.localDateKey(NaN), null);

    [null, undefined, 42, 'bad', []].forEach((bad) => {
        const norm = Stats.normalizeTargetRecord('book-1', bad);
        assert.equal(norm.bookId, 'book-1');
        assert.equal(norm.bookTarget, null);
        assert.deepEqual(norm.chapterTargets, {});
        assert.deepEqual(norm.daily, {});
    });

    const legacy = Stats.normalizeTargetRecord('book-1', { bookId: 'book-1', words: 80000 });
    assert.equal(legacy.bookTarget, 80000);

    const corrupt = Stats.normalizeTargetRecord('book-1', {
        bookId: 'book-1',
        bookTarget: -5,
        chapterTargets: { '01.md': 1200, '02.md': 0, '': 500, '03.md': 99999999 },
        daily: {
            '2026-02-30': { startWords: 0, endWords: 100 },
            '2026-11-27': { startWords: 100, endWords: 350 },
            '2026-11-28': { startWords: -1, endWords: 10 },
            'bad-date': { startWords: 0, endWords: 10 }
        },
        updatedAt: -9
    });
    assert.equal(corrupt.bookTarget, null);
    assert.deepEqual(corrupt.chapterTargets, { '01.md': 1200 });
    assert.deepEqual(Object.keys(corrupt.daily), ['2026-11-27']);
    assert.equal(corrupt.daily['2026-11-27'].netWords, 250);
    assert.equal(corrupt.updatedAt, 0);

    const manyDaily = {};
    let cursor = Date.UTC(2024, 0, 1);
    for (let i = 0; i < 800; i++) {
        const dt = new Date(cursor + i * 86400000);
        const key = dt.toISOString().slice(0, 10);
        manyDaily[key] = { startWords: i * 10, endWords: i * 10 + 50 };
    }
    const trimmed = Stats.normalizeTargetRecord('book-1', { bookId: 'book-1', daily: manyDaily });
    assert.equal(Object.keys(trimmed.daily).length, Stats.MAX_DAILY_DAYS);
    assert.ok(JSON.stringify(trimmed).length < 100 * 1024);
});

test('stats: updateTargets sets, clears, and validates book and chapter targets', () => {
    const base = Stats.normalizeTargetRecord('book-1', null);
    const setBook = Stats.updateTargets(base, { bookTarget: 50000, chapterTarget: { path: '01.md', target: 2500 } }, 100);
    assert.equal(setBook.ok, true);
    assert.equal(setBook.record.bookTarget, 50000);
    assert.equal(setBook.record.chapterTargets['01.md'], 2500);
    assert.equal(setBook.record.updatedAt, 100);

    const cleared = Stats.updateTargets(setBook.record, { bookTarget: null, chapterTarget: { path: '01.md', target: '' } }, 200);
    assert.equal(cleared.ok, true);
    assert.equal(cleared.record.bookTarget, null);
    assert.equal(cleared.record.chapterTargets['01.md'], undefined);

    [0, -10, 1.5, Stats.MAX_TARGET_WORDS + 1, '500'].forEach((bad) => {
        const res = Stats.updateTargets(base, { bookTarget: bad }, 300);
        assert.equal(res.ok, false);
        assert.equal(res.code, 'target-invalid');
    });
    const badCh = Stats.updateTargets(base, { chapterTarget: { path: '', target: 500 } }, 300);
    assert.equal(badCh.ok, false);
    assert.equal(badCh.code, 'target-invalid');
});

test('stats: recordDailyProgress, computeStreak, and summarizeTargets track daily net words and streaks', () => {
    let rec = Stats.normalizeTargetRecord('book-1', { bookId: 'book-1', bookTarget: 1000, chapterTargets: { '01.md': 400 } });
    rec = Stats.recordDailyProgress(rec, 150, '2024-02-28', 10, 100);
    assert.deepEqual(rec.daily['2024-02-28'], { startWords: 100, endWords: 150, netWords: 50 });

    rec = Stats.recordDailyProgress(rec, 130, '2024-02-28', 20, 999);
    assert.deepEqual(rec.daily['2024-02-28'], { startWords: 100, endWords: 130, netWords: 30 });

    rec = Stats.recordDailyProgress(rec, 200, '2024-02-29', 30, 130);
    rec = Stats.recordDailyProgress(rec, 260, '2024-03-01', 40, 200);
    assert.equal(Stats.computeStreak(rec.daily, '2024-03-01'), 3);
    assert.equal(Stats.computeStreak(rec.daily, '2024-03-02'), 3);
    assert.equal(Stats.computeStreak(rec.daily, '2024-03-03'), 0);

    const zeroDay = Stats.recordDailyProgress(rec, 260, '2024-03-02', 50, 260);
    assert.equal(Stats.computeStreak(zeroDay.daily, '2024-03-02'), 3);
    assert.equal(Stats.computeStreak(zeroDay.daily, '2024-03-03'), 0);

    const deletedDay = Stats.recordDailyProgress(rec, 210, '2024-03-02', 60, 260);
    assert.equal(deletedDay.daily['2024-03-02'].netWords, -50);
    assert.equal(Stats.computeStreak(deletedDay.daily, '2024-03-03'), 0);

    const summary = Stats.summarizeTargets(rec, { words: 1200, chapters: [{ path: '01.md', words: 300 }] }, '01.md', '2024-03-01');
    assert.equal(summary.bookPercent, 100);
    assert.equal(summary.chapterPercent, 75);
    assert.equal(summary.streak, 3);
    assert.equal(summary.today.netWords, 60);
    assert.deepEqual(summary.history.map((h) => h.date), ['2024-03-01', '2024-02-29', '2024-02-28']);
});
