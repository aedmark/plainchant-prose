const fs = require('fs');
const path = require('path');

test('narration: default rate, presets, and WPM validation enforce bounded prose rates', () => {
    assert.equal(Narration.DEFAULT_WPM, 150);
    assert.equal(Narration.MIN_WPM, 80);
    assert.equal(Narration.MAX_WPM, 400);
    assert.ok(Narration.PRESETS.some((p) => p.wpm === Narration.DEFAULT_WPM));

    assert.equal(Narration.normalizeWpm(150).ok, true);
    assert.equal(Narration.normalizeWpm(250).wpm, 250);
    assert.equal(Narration.effectiveWpm(250), 250);

    [79, 401, 150.5, '150', null, NaN].forEach((bad) => {
        const res = Narration.normalizeWpm(bad);
        assert.equal(res.ok, false);
        assert.equal(res.code, 'wpm-invalid');
        assert.equal(res.wpm, Narration.DEFAULT_WPM);
        assert.equal(Narration.effectiveWpm(bad), Narration.DEFAULT_WPM);
    });
});

test('narration: estimateSeconds and formatDuration compute exact rounded durations', () => {
    assert.equal(Narration.estimateSeconds(0, 150), 0);
    assert.equal(Narration.estimateSeconds(-10, 150), 0);
    assert.equal(Narration.estimateSeconds(150, 150), 60);
    assert.equal(Narration.estimateSeconds(300, 150), 120);
    assert.equal(Narration.estimateSeconds(300, 300), 60);

    assert.equal(Narration.formatDuration(0), '0s');
    assert.equal(Narration.formatDuration(45), '45s');
    assert.equal(Narration.formatDuration(60), '1m');
    assert.equal(Narration.formatDuration(95), '1m 35s');
    assert.equal(Narration.formatDuration(3660), '1h 1m');
});

test('narration: estimateChapter and estimateBook count printable words only and never mutate inputs', () => {
    const files = {
        'book.txt': 'Title: Salt\nAuthor: A. Writer\nLanguage: en\n\n01.md\n',
        '01.md': '# Title\n= Synopsis excluded\n\n' + Array(149).fill('word').join(' ') + '.\n[[Author note excluded]]\n',
        'unlisted.md': '# Unlisted\n\n' + Array(500).fill('ignored').join(' ') + '.\n',
        'research/notes.md': '# Research\n\n' + Array(500).fill('ignored').join(' ') + '.\n'
    };
    const snapshotBefore = JSON.stringify(files);
    const estDefault = Narration.estimateBook(files);
    assert.equal(estDefault.wpm, 150);
    assert.equal(estDefault.words, 150);
    assert.equal(estDefault.seconds, 60);
    assert.equal(estDefault.formatted, '1m');
    assert.equal(estDefault.chapters.length, 1);
    assert.equal(estDefault.chapters[0].scenes[0].words, 149);

    const estFast = Narration.estimateBook(files, 300);
    assert.equal(estFast.wpm, 300);
    assert.equal(estFast.seconds, 30);
    assert.equal(estFast.formatted, '30s');
    assert.equal(JSON.stringify(files), snapshotBefore);
});

test('narration: pure module stays free of DOM, IndexedDB, Tauri, and Node APIs', () => {
    const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'narration.js'), 'utf8');
    ['window', 'document', 'indexedDB', 'localStorage', '__TAURI'].forEach((forbidden) => {
        assert.ok(!new RegExp('\\b' + forbidden + '\\b').test(code), 'src/narration.js must not reference ' + forbidden);
    });
    assert.ok(!/require\s*\(\s*['"](?:fs|path|node:)/.test(code), 'src/narration.js must not require Node built-ins');
});
