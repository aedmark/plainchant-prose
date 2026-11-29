const fs = require('fs');
const path = require('path');

function sampleFiles() {
    return {
        'book.txt': [
            'Title: Salt: "Low Tide"',
            'Author: A. Writer',
            'Language: en',
            'Publisher: Harbour Press',
            '',
            'Part: Act One',
            '01.md',
            '02.md'
        ].join('\n') + '\n',
        '01.md': [
            '\uFEFF# Chapter One',
            '= Opening synopsis',
            '',
            'Mara walked [[check tide time]] along the pier.[^1]',
            '',
            '* * *',
            '',
            '/* Cut paragraph.',
            'Second cut line. */',
            '',
            'She heard the bell.',
            '',
            '[^1]: First chapter note.'
        ].join('\r\n'),
        '02.md': [
            '# Chapter Two',
            '= Second synopsis',
            '',
            'A lantern answered.[^1]',
            '',
            '[^1]: Second chapter note.'
        ].join('\n'),
        'unlisted.md': '# Unlisted\n\nShould not appear.\n',
        'research/notes.md': '# Research\n\nShould not appear.\n'
    };
}

test('markdown-export: default build strips notes, synopses, and boneyards without mutating inputs', () => {
    const files = {
        'book.txt': sampleFiles()['book.txt'],
        '01.md': sampleFiles()['01.md'],
        '02.md': sampleFiles()['02.md'],
        'research/notes.md': sampleFiles()['research/notes.md']
    };
    const before = JSON.stringify(files);
    const res = MarkdownExport.build(files);
    assert.equal(res.ok, true);
    assert.equal(res.fileName, 'salt-low-tide.md');
    assert.equal(res.chapterCount, 2);
    assert.equal(res.footnoteCount, 2);
    assert.equal(JSON.stringify(files), before);

    assert.ok(res.markdown.includes('title: "Salt: \\"Low Tide\\""'));
    assert.ok(res.markdown.includes('author: "A. Writer"'));
    assert.ok(res.markdown.includes('# Act One'));
    assert.ok(res.markdown.includes('Mara walked along the pier.[^1]'));
    assert.ok(!res.markdown.includes('check tide time'));
    assert.ok(!res.markdown.includes('Opening synopsis'));
    assert.ok(!res.markdown.includes('Second synopsis'));
    assert.ok(!res.markdown.includes('Cut paragraph'));
    assert.ok(!res.markdown.includes('Research'));
    assert.ok(!res.markdown.includes('\uFEFF'));
    assert.ok(!res.markdown.includes('\r'));

    // Multi-chapter footnote renumbering avoids colliding [^1] labels.
    assert.ok(res.markdown.includes('[^1]: First chapter note.'));
    assert.ok(res.markdown.includes('A lantern answered.[^2]'));
    assert.ok(res.markdown.includes('[^2]: Second chapter note.'));
});

test('markdown-export: opt-in flags selectively include notes, synopses, or boneyards', () => {
    const files = {
        'book.txt': 'Title: Opts\nAuthor: W\nLanguage: en\n\n01.md\n',
        '01.md': '# One\n= Scene summary\n\nText [[author note]] /* cut text */ end.\n'
    };

    const withNotes = MarkdownExport.build(files, { includeNotes: true });
    assert.ok(withNotes.markdown.includes('[[author note]]'));
    assert.ok(!withNotes.markdown.includes('Scene summary'));
    assert.ok(!withNotes.markdown.includes('cut text'));

    const withSynopses = MarkdownExport.build(files, { includeSynopses: true });
    assert.ok(!withSynopses.markdown.includes('[[author note]]'));
    assert.ok(withSynopses.markdown.includes('= Scene summary'));
    assert.ok(!withSynopses.markdown.includes('cut text'));

    const withBoneyards = MarkdownExport.build(files, { includeBoneyards: true });
    assert.ok(!withBoneyards.markdown.includes('[[author note]]'));
    assert.ok(!withBoneyards.markdown.includes('Scene summary'));
    assert.ok(withBoneyards.markdown.includes('/* cut text */'));
});

test('markdown-export: refuses export when book has blocking diagnostics', () => {
    const broken = {
        'book.txt': 'Title: Broken\nAuthor: W\nLanguage: en\n\n01.md\n',
        '01.md': '# One\n\n[[unclosed note\n'
    };
    const res = MarkdownExport.build(broken);
    assert.equal(res.ok, false);
    assert.equal(res.exportBlocking, true);
});

test('markdown-export: pure module stays free of DOM, IndexedDB, Tauri, and Node APIs', () => {
    const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'markdown-export.js'), 'utf8');
    ['window', 'document', 'indexedDB', 'localStorage', '__TAURI'].forEach((forbidden) => {
        assert.ok(!new RegExp('\\b' + forbidden + '\\b').test(code), 'src/markdown-export.js must not reference ' + forbidden);
    });
    assert.ok(!/require\s*\(\s*['"](?:fs|path|node:)/.test(code), 'src/markdown-export.js must not require Node built-ins');
});
