const fs = require('fs');
const path = require('path');

test('prose-xhtml: converts headings, paragraphs, quotes, emphasis, scene breaks, and valid footnotes', () => {
    const source = [
        '# The Harbour',
        '= Opening synopsis excluded',
        '',
        'First *italic* line',
        'joined with **bold** text.[^n1]',
        '',
        '## Section Two',
        '',
        '> Quoted *thought* line.',
        '',
        '* * *',
        '',
        'After the break. [[Private note excluded]] /* Cut text excluded */',
        '',
        '[^n1]: Footnote *body* text.'
    ].join('\n');

    const res = ProseXhtml.chapterToXhtml(source, { language: 'en-GB', cssHref: '../css/book.css', path: 'OEBPS/text/ch1.xhtml' });
    assert.equal(res.title, 'The Harbour');
    assert.equal(res.noteCount, 1);
    assert.equal(res.exportBlocking, false);

    assert.includes(res.xhtml, '<title>The Harbour</title>');
    assert.includes(res.xhtml, 'xml:lang="en-GB" lang="en-GB"');
    assert.includes(res.xhtml, '<h1>The Harbour</h1>');
    assert.includes(res.xhtml, '<h2>Section Two</h2>');
    assert.includes(res.xhtml, '<p>First <em>italic</em> line joined with <strong>bold</strong> text.');
    assert.includes(res.xhtml, '<blockquote><p>Quoted <em>thought</em> line.</p></blockquote>');
    assert.includes(res.xhtml, '<hr/>');
    assert.includes(res.xhtml, '<a epub:type="noteref" role="doc-noteref" class="noteref" href="#note-1" id="ref-1">1</a>');
    assert.includes(res.xhtml, '<aside epub:type="footnote" role="doc-footnote" class="footnote" id="note-1"><p><a href="#ref-1">1.</a> Footnote <em>body</em> text.</p></aside>');

    assert.excludes(res.xhtml, 'Opening synopsis excluded');
    assert.excludes(res.xhtml, 'Private note excluded');
    assert.excludes(res.xhtml, 'Cut text excluded');

    const parsed = XmlAst.parse(res.xhtml);
    assert.equal(parsed.wellFormed, true);
    const checked = Xhtml.check(res.xhtml, { path: 'OEBPS/text/ch1.xhtml' });
    assert.deepEqual(checked.problems, []);
});

test('prose-xhtml: escapes hostile raw HTML, entities, attributes, and strips illegal XML control characters', () => {
    const hostile = [
        '# Title <script>alert(1)</script> & "quotes"',
        '',
        'Raw <img src=x onerror=alert(1)> and "><svg onload=1> plus &nbsp; and \x00null.'
    ].join('\n');

    const res = ProseXhtml.chapterToXhtml(hostile, { language: 'en"><script>', cssHref: 'a.css" onclick="x' });
    const parsed = XmlAst.parse(res.xhtml);
    assert.equal(parsed.wellFormed, true);
    const checked = Xhtml.check(res.xhtml, { path: 'OEBPS/text/hostile.xhtml' });
    assert.deepEqual(checked.problems, []);

    const tags = new Set(parsed.elements.map((el) => el.local));
    assert.ok(!tags.has('script'), 'raw <script> must never become an element');
    assert.ok(!tags.has('img'), 'raw <img> must never become an element');
    assert.ok(!tags.has('svg'), 'raw <svg> must never become an element');
    assert.includes(res.xhtml, '&lt;script&gt;alert(1)&lt;/script&gt;');
    assert.includes(res.xhtml, '&lt;img src=x onerror=alert(1)&gt;');
    assert.excludes(res.xhtml, '\x00');
});

test('prose-xhtml: leaves missing or ambiguous footnote references as literal escaped text', () => {
    const source = '# Notes\n\nMissing [^miss] and duplicate [^dup] twice [^dup].\n\n[^dup]: Def.\n';
    const res = ProseXhtml.chapterToXhtml(source);
    assert.equal(res.noteCount, 0);
    assert.includes(res.xhtml, '[^miss]');
    assert.includes(res.xhtml, '[^dup]');
    assert.excludes(res.xhtml, 'doc-noteref');
    assert.equal(XmlAst.parse(res.xhtml).wellFormed, true);
});

test('prose-xhtml: endnotes mode emits Scribe-compatible notes.xhtml and source-located footnote diagnostics', () => {
    const ch1 = Prose.parseChapter('# One\n\nText[^a].\n\n[^a]: First note.\n', '01.md');
    const res = ProseXhtml.chapterToXhtml(ch1, {
        language: 'en', noteMode: 'endnotes', notesHref: 'notes.xhtml', chapterHref: 'chapter-01.xhtml', noteStartNumber: 1
    });
    assert.equal(res.noteCount, 1);
    assert.includes(res.xhtml, '<a epub:type="noteref" role="doc-noteref" class="noteref" href="notes.xhtml#endnote-1" id="endref-1">1</a>');
    assert.excludes(res.xhtml, 'aside');
    const notesXhtml = ProseXhtml.notesDocument(res.notes, { language: 'en', cssHref: '../css/book.css' });
    assert.includes(notesXhtml, '<li epub:type="endnote" class="endnote" id="endnote-1"><p><a href="chapter-01.xhtml#endref-1">1.</a> First note.</p></li>');
    assert.equal(XmlAst.parse(notesXhtml).wellFormed, true);
    assert.deepEqual(Xhtml.check(notesXhtml, { path: 'OEBPS/text/notes.xhtml' }).problems, []);

    const bad = Prose.parseChapter('# Bad\n\nMissing[^m], dup[^d][^d].\n\n[^d]: One.\n[^d]: Two.\n[^u]: Unused.\n', 'bad.md');
    const diags = ProseXhtml.footnoteDiagnostics(bad);
    const codes = new Set(diags.map((d) => d.code));
    assert.ok(codes.has('footnote-definition-missing'));
    assert.ok(codes.has('footnote-reference-duplicate'));
    assert.ok(codes.has('footnote-definition-duplicate'));
    assert.ok(codes.has('footnote-definition-unused'));
    assert.ok(diags.every((d) => d.path === 'bad.md' && d.range && Number.isInteger(d.range.start)));
});

test('prose-xhtml: pure module stays free of DOM, IndexedDB, Tauri, and Node APIs', () => {
    const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'prose-xhtml.js'), 'utf8');
    ['window', 'document', 'indexedDB', 'localStorage', '__TAURI'].forEach((forbidden) => {
        assert.ok(!new RegExp('\\b' + forbidden + '\\b').test(code), 'src/prose-xhtml.js must not reference ' + forbidden);
    });
    assert.ok(!/require\s*\(\s*['"](?:fs|path|node:)/.test(code), 'src/prose-xhtml.js must not require Node built-ins');
});
