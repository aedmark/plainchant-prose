async function expectReject(fn, pattern, label) {
    let error = null;
    try {
        await fn();
    } catch (caught) {
        error = caught;
    }
    assert.ok(error, label || 'expected promise rejection');
    if (pattern) {
        assert.ok(pattern.test(String(error && error.message || error)),
            (label || 'rejection') + ' got: ' + (error && error.message || error));
    }
}

test('abuse-matrix: hostile Markdown never executes or throws across parse, preview, XHTML, EPUB, DOCX, binder, search, stats, and narration (P5-04)', async () => {
    const hostileChapter = [
        '# <img src=x onerror=alert(1)>',
        '',
        '<script>alert(1)</script> <svg onload="alert(1)">',
        '',
        '[click](javascript:alert(1)) [data](data:text/html,<script>alert(1)</script>)',
        '',
        '*'.repeat(4000) + 'nested',
        '',
        'Control\u0000\u0001\u000B\u000C\u202Echars [^<script>]',
        '',
        '[^<script>]: <img src=x onerror=alert(2)>',
        '',
        '[[unclosed private note',
        '/*unclosed boneyard'
    ].join('\n');

    const printableChapter = [
        '# <img src=x onerror=alert(1)>',
        '',
        '<script>alert(1)</script> <svg onload="alert(1)">',
        '',
        '[click](javascript:alert(1))',
        '',
        'Control\u0001\u000B\u000C\u202Echars [^bad]',
        '',
        '[^bad]: <img src=x onerror=alert(2)>'
    ].join('\n');

    const index = [
        'Title: <script>alert(1)</script>',
        'Author: Bob\u0001 & "Alice"',
        'Language: en',
        '',
        '01.md'
    ].join('\n');

    const hostileFiles = { 'book.txt': index, '01.md': hostileChapter };
    const book = Prose.parse(hostileFiles);
    assert.ok(book && book.chapters.length === 1);
    assert.equal(book.exportBlocking, true, 'unclosed private marks block export');

    const previewHtml = Prose.toHTML(book.chapters[0]);
    assert.ok(!/<(?:script|img|svg)\b/i.test(previewHtml), 'Prose.toHTML escapes hostile HTML tags');
    assert.ok(previewHtml.includes('&lt;script&gt;') && previewHtml.includes('&lt;img '), 'Prose.toHTML preserves escaped script/img text');

    const xhtmlRes = ProseXhtml.chapterToXhtml(book.chapters[0], { language: 'en' });
    assert.ok(xhtmlRes && typeof xhtmlRes.xhtml === 'string', 'ProseXhtml returns an XHTML string');
    assert.ok(!/<(?:script|img|svg)\b|[\u0000-\u0008\u000B\u000C\u000E-\u001F]/i.test(xhtmlRes.xhtml), 'ProseXhtml strips illegal XML controls and escapes scripts');
    const xmlCheck = XmlAst.parse(xhtmlRes.xhtml);
    assert.equal(xmlCheck.errors.length, 0, 'ProseXhtml output stays well-formed XML: ' + JSON.stringify(xmlCheck.errors));

    const blockedEpub = await EpubHandoff.build(hostileFiles, { appName: 'Plainchant Prose' });
    assert.equal(blockedEpub.ok, false, 'EpubHandoff refuses unclosed private marks');
    const blockedMd = MarkdownExport.build(hostileFiles);
    assert.equal(blockedMd.ok, false, 'MarkdownExport refuses unclosed private marks');
    const blockedDocx = await DocxExport.build(hostileFiles);
    assert.equal(blockedDocx.ok, false, 'DocxExport refuses unclosed private marks');

    const printableFiles = { 'book.txt': index, '01.md': printableChapter };
    const epub = await EpubHandoff.build(printableFiles, { appName: 'Plainchant Prose' });
    assert.equal(epub.ok, true);
    const md = MarkdownExport.build(printableFiles);
    assert.equal(md.ok, true);
    const docx = await DocxExport.build(printableFiles);
    assert.equal(docx.ok, true);
    const readBack = await Docx.read(docx.bytes);
    assert.ok(readBack && Array.isArray(readBack.blocks) && readBack.blocks.length > 0 && readBack.skipped.length === 0,
        'Docx.read self-parses hostile DOCX cleanly');

    const binder = BookChange.binder(hostileFiles);
    assert.equal(binder.items.length, 1);
    const found = BookChange.findInBook(hostileFiles, 'alert');
    assert.ok(found.total >= 1);
    const stats = Stats.countBook(hostileFiles);
    assert.ok(stats.words >= 0);
    const narration = Narration.estimateBook(hostileFiles, 150);
    assert.ok(narration.seconds >= 0);
});

test('abuse-matrix: oversized files and books are refused cleanly across parser, store schema, and ZIP archive (P5-04)', async () => {
    const bigText = 'a'.repeat(5242881);
    const parsedBig = Prose.parseChapter(bigText, 'big.md');
    assert.ok(parsedBig.diagnostics.some((d) => d.code === 'source-too-large'), 'Prose.parseChapter refuses oversized text');

    const smallCap = Prose.parseChapter('x'.repeat(200), '01.md', { maxSourceLength: 100 });
    assert.ok(smallCap.diagnostics.some((d) => d.code === 'source-too-large'), 'Prose.parseChapter respects maxSourceLength');

    const bigFileCheck = StoreSchema.validateFile({
        bookId: 'b1', path: '01.md', kind: 'text', role: 'chapter', revision: 0, text: bigText, bytes: null, exact: null, updatedAt: 1
    });
    assert.equal(bigFileCheck.ok, false);
    assert.equal(bigFileCheck.code, 'file-text-invalid');

    const bigBinCheck = StoreSchema.validateFile({
        bookId: 'b1', path: 'research/huge.bin', kind: 'binary', role: 'research', revision: 0, text: null,
        bytes: new Uint8Array(67108865), exact: 'sha256:' + '0'.repeat(64), updatedAt: 1
    });
    assert.equal(bigBinCheck.ok, false);
    assert.equal(bigBinCheck.code, 'file-binary-invalid');

    const manyFilesCheck = StoreSchema.validateSnapshot(
        { id: 'b1', title: 'T', revision: 0, createdAt: 1, updatedAt: 1, deletedAt: null },
        Array.from({ length: 10001 }, (_, i) => ({
            bookId: 'b1', path: 'research/' + i + '.bin', kind: 'binary', role: 'research',
            revision: 0, text: null, bytes: new Uint8Array([1]), exact: 'sha256:' + '0'.repeat(64), updatedAt: 1
        }))
    );
    assert.equal(manyFilesCheck.ok, false);

    const overEntryZip = Zip.build([
        { path: 'book.txt', data: 'Title: T\nAuthor: A\nLanguage: en\n\n01.md\n' },
        { path: '01.md', data: 'ok' }
    ]);
    await expectReject(() => Epub.unzip(overEntryZip, { kind: 'book-folder', limits: { entries: 100, file: 10, total: 1000 } }),
        /exceeds|size|limit|large|byte|fit/i, 'Epub.unzip file limit');
});

test('abuse-matrix: Zip.build and BookArchive reject traversal, absolute, backslash, reserved recovery, unmanaged, and colliding layouts (P5-04)', async () => {
    const validIndex = 'Title: T\nAuthor: A\nLanguage: en\n\n01.md\n';
    for (const [badPath, label] of [
        ['../evil.md', 'traversal'],
        ['research/../../etc/passwd', 'deep traversal']
    ]) {
        assert.throws(() => Zip.build([
            { path: 'book.txt', data: validIndex },
            { path: '01.md', data: '# One\n' },
            { path: badPath, data: 'payload' }
        ]), /Cannot put|path|unsafe|invalid/i, 'Zip.build accepted malicious entry: ' + label);
    }

    for (const [badPath, label] of [
        ['etc/passwd', 'unmanaged path'],
        ['01\u0000.md', 'NUL char'],
        ['.plainchant-prose-recovery/op.json', 'reserved recovery area'],
        ['evil.exe', 'unmanaged root binary'],
        ['sub/evil.bin', 'unmanaged nested binary outside research']
    ]) {
        const zip = Zip.build([
            { path: 'book.txt', data: validIndex },
            { path: '01.md', data: '# One\n' },
            { path: badPath, data: 'payload' }
        ]);
        await expectReject(() => BookArchive.read(zip), /path|unsafe|invalid|reserved|managed|chapter|folder|book|supported|allowed/i,
            'BookArchive accepted malicious entry: ' + label);
    }

    const caseCollide = Zip.build([
        { path: 'book.txt', data: validIndex },
        { path: 'Chapter.md', data: '# A\n' },
        { path: 'chapter.md', data: '# B\n' }
    ]);
    await expectReject(() => BookArchive.read(caseCollide), /same name|collid|duplicate|case/i, 'BookArchive rejects case collision');

    const unicodeCollide = Zip.build([
        { path: 'book.txt', data: validIndex },
        { path: 'cafe\u0301.md', data: '# NFD\n' },
        { path: 'caf\u00e9.md', data: '# NFC\n' }
    ]);
    await expectReject(() => BookArchive.read(unicodeCollide), /same name|collid|duplicate|unicode/i, 'BookArchive rejects Unicode NFD/NFC collision');
});
