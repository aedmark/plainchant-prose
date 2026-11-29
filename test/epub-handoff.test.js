const fs = require('fs');
const path = require('path');
const { novelFixture, nonfictionFixture } = require('./handoff-fixtures.js');

test('epub-handoff: builds valid EPUB 3.3 packages for novel and non-fiction fixtures without mutating source', async () => {
    const novel = novelFixture();
    const beforeNovel = JSON.stringify(novel);
    const builtNovel = await EpubHandoff.build(novel, {
        uuid: '11111111-1111-4111-8111-111111111111',
        now: '2026-11-28T12:00:00Z'
    });
    assert.equal(builtNovel.ok, true);
    assert.equal(builtNovel.fileName, 'the-salt-road.epub');
    assert.equal(builtNovel.chapterCount, 3);
    assert.equal(builtNovel.noteCount, 2);
    assert.equal(builtNovel.order[0], 'mimetype');
    assert.equal(JSON.stringify(novel), beforeNovel);

    // Verify stored uncompressed mimetype at ZIP start (EPUB 3.3 §4.2).
    assert.equal(Buffer.from(builtNovel.bytes.slice(30, 38)).toString('ascii'), 'mimetype');
    assert.equal(Buffer.from(builtNovel.bytes.slice(38, 58)).toString('ascii'), 'application/epub+zip');

    assert.includes(builtNovel.files['OEBPS/nav.xhtml'], '<span>Part One</span>');
    assert.includes(builtNovel.files['OEBPS/nav.xhtml'], '<span>Part Two</span>');
    assert.includes(builtNovel.files['OEBPS/text/chapter-01.xhtml'], '<hr/>');
    assert.includes(builtNovel.files['OEBPS/text/chapter-03.xhtml'], 'id="endref-2"');
    assert.includes(builtNovel.files['OEBPS/text/notes.xhtml'], 'id="endnote-2"');
    assert.excludes(builtNovel.files['OEBPS/text/chapter-01.xhtml'], 'Private note');
    assert.excludes(builtNovel.files['OEBPS/text/chapter-01.xhtml'], 'Boneyard');
    assert.excludes(builtNovel.files['OEBPS/text/chapter-01.xhtml'], 'Mara waits');

    const imported = await Epub.read(builtNovel.bytes);
    assert.equal(Book.read(imported.entries).problems.filter((p) => p.severity === 'error').length, 0);

    const nf = nonfictionFixture();
    const builtNf = await EpubHandoff.build(nf, {
        uuid: '22222222-2222-4222-8222-222222222222',
        now: '2026-11-28T12:00:00Z'
    });
    assert.equal(builtNf.ok, true);
    assert.includes(builtNf.files['OEBPS/content.opf'], '<dc:date>2026-11</dc:date>');
    assert.includes(builtNf.files['OEBPS/content.opf'], '<dc:publisher>North Star Press</dc:publisher>');
    assert.includes(builtNf.files['OEBPS/content.opf'], 'belongs-to-collection');
    assert.includes(builtNf.files['OEBPS/text/chapter-01.xhtml'], '<h2>Tide Gauges</h2>');
    assert.includes(builtNf.files['OEBPS/text/chapter-01.xhtml'], '<h3>Calibration</h3>');
});

test('epub-handoff: blocks export when source has export-blocking diagnostics', async () => {
    const blocked = {
        'book.txt': 'Title: Broken\nAuthor: A. Writer\nLanguage: en\n\n01.md\n',
        '01.md': '# Broken\n\n[[unclosed private note\n'
    };
    const res = await EpubHandoff.build(blocked);
    assert.equal(res.ok, false);
    assert.equal(res.code, 'export-blocked');
    assert.equal(res.exportBlocking, true);
    assert.equal(res.files, null);
});

test('epub-handoff: pure module stays free of DOM, IndexedDB, Tauri, and Node APIs', () => {
    const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'epub-handoff.js'), 'utf8');
    ['window', 'document', 'indexedDB', 'localStorage', '__TAURI'].forEach((forbidden) => {
        assert.ok(!new RegExp('\\b' + forbidden + '\\b').test(code), 'src/epub-handoff.js must not reference ' + forbidden);
    });
    assert.ok(!/require\s*\(\s*['"](?:fs|path|node:)/.test(code), 'src/epub-handoff.js must not require Node built-ins');
});
