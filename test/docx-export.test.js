const fs = require('fs');
const os = require('os');
const path = require('path');
const child = require('child_process');
const { pathToFileURL } = require('url');
const HandoffFixtures = require('./handoff-fixtures.js');

function findSofficeBin() {
    if (process.env.PROSE_SKIP_SOFFICE === '1') return null;
    if (process.env.SOFFICE) return fs.existsSync(process.env.SOFFICE) ? process.env.SOFFICE : null;
    try {
        return child.execFileSync('which', ['soffice'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null;
    } catch (e) {
        return null;
    }
}

test('docx-export: novel and non-fiction fixtures build valid OOXML archives that survive hostile Docx.read self-parse', async () => {
    for (const fixture of [HandoffFixtures.novelFixture(), HandoffFixtures.nonfictionFixture()]) {
        const built = DocxExport.build(fixture);
        assert.equal(built.ok, true);
        assert.ok(built.bytes instanceof Uint8Array && built.bytes.length > 500);

        const entries = Zip.list(built.bytes);
        const paths = entries.map((e) => e.path);
        assert.equal(new Set(paths).size, paths.length);
        assert.ok(paths.includes('[Content_Types].xml'));
        assert.ok(paths.includes('word/document.xml'));
        assert.ok(paths.includes('word/styles.xml'));

        for (const entry of entries) {
            const xml = new TextDecoder().decode(entry.data);
            const ast = XmlAst.parse(xml);
            assert.equal(ast.wellFormed, true, entry.path + ' must be well-formed XML');
        }

        // Treat generated .docx bytes as untrusted input through Docx.read.
        const parsed = await Docx.read(built.bytes);
        assert.equal(parsed.skipped.length, 0);
        assert.ok(parsed.title.length > 0);
        assert.ok(parsed.creator.length > 0);
        assert.ok(parsed.blocks.some((b) => b.type === 'heading' && b.level === 1));
        assert.ok(parsed.blocks.some((b) => b.type === 'para'));
        assert.ok(Object.keys(parsed.notes.footnote).length >= 1);
    }
});

test('docx-export: hostile characters, colliding footnote labels, private marks, and research stay isolated', async () => {
    const files = {
        'book.txt': 'Title: Salt & <Ash>\nAuthor: A. "Writer"\nLanguage: en\n\nPart: Act <One>\n01.md\n02.md\n',
        '01.md': [
            '# Chapter <One>',
            '= Secret synopsis 01',
            '',
            'Literal <w:t>tag</w:t> & **bold** *italic*.[^1]',
            '',
            '* * *',
            '',
            '> Quoted [[hidden note]] line.',
            '',
            '/* Secret boneyard */',
            '',
            '[^1]: First note & <xml>.'
        ].join('\n'),
        '02.md': '# Chapter Two\n\nSecond.[^1]\n\n[^1]: Second note.\n',
        'research/secret.md': '# Research\n\nHidden research.\n'
    };

    const builtFiles = DocxExport.buildFiles(files);
    assert.equal(builtFiles.ok, true);
    assert.equal(builtFiles.footnoteCount, 2);
    const allXml = builtFiles.parts.map((p) => p.data).join('\n');
    ['Secret synopsis 01', 'hidden note', 'Secret boneyard', 'Hidden research'].forEach((secret) => {
        assert.excludes(allXml, secret, 'private or excluded content leaked: ' + secret);
    });

    const built = DocxExport.build(files);
    const parsed = await Docx.read(built.bytes);
    assert.equal(parsed.title, 'Salt & <Ash>');
    assert.equal(parsed.creator, 'A. "Writer"');
    const paras = parsed.blocks.filter((b) => b.type === 'para').map((b) => b.html).join('\n');
    assert.includes(paras, '&lt;w:t&gt;tag&lt;/w:t&gt;');
    assert.includes(paras, '<strong>bold</strong>');
    assert.includes(paras, '<em>italic</em>');
    assert.ok(parsed.blocks.some((b) => b.type === 'quote'));
    assert.ok(parsed.blocks.some((b) => b.type === 'break'));
    assert.equal(Object.keys(parsed.notes.footnote).length, 2);
});

test('docx-export: refuses blocking diagnostics and keeps module free of DOM/Node APIs', () => {
    const blocked = DocxExport.build({
        'book.txt': 'Title: Broken\nAuthor: W\nLanguage: en\n\n01.md\n',
        '01.md': '# One\n\n[[unclosed\n'
    });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.exportBlocking, true);

    const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'docx-export.js'), 'utf8');
    ['window', 'indexedDB', 'localStorage', '__TAURI'].forEach((forbidden) => {
        assert.ok(!new RegExp('\\b' + forbidden + '\\b').test(code), 'src/docx-export.js must not reference ' + forbidden);
    });
    assert.ok(!/(?:\bdocument\.(?!(?:xml|main)\b)|typeof\s+document\b)/.test(code), 'src/docx-export.js must not access DOM document');
    assert.ok(!/require\s*\(\s*['"](?:fs|path|node:)/.test(code), 'src/docx-export.js must not require Node built-ins');
});

const sofficeBin = findSofficeBin();
if (!sofficeBin) {
    console.log('  skip docx-export-libreoffice: soffice not available');
} else {
    test('docx-export: LibreOffice opens and re-saves exported novel and non-fiction .docx manuscripts cleanly', async () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prose-docx-lo-'));
        try {
            const profileUrl = pathToFileURL(path.join(dir, 'profile')).href;
            for (const item of [
                { name: 'novel', files: HandoffFixtures.novelFixture() },
                { name: 'nonfiction', files: HandoffFixtures.nonfictionFixture() }
            ]) {
                const built = DocxExport.build(item.files);
                const inPath = path.join(dir, item.name + '.docx');
                fs.writeFileSync(inPath, built.bytes);

                child.execFileSync(sofficeBin, [
                    '-env:UserInstallation=' + profileUrl,
                    '--headless', '--convert-to', 'txt:Text', '--outdir', dir, inPath
                ], { stdio: 'ignore', timeout: 120000 });
                const txt = fs.readFileSync(path.join(dir, item.name + '.txt'), 'utf8');
                assert.ok(txt.length > 100);
                assert.ok(!/author note|boneyard|synopsis/i.test(txt), 'private text appeared in LibreOffice txt');

                const roundDir = path.join(dir, item.name + '-round');
                fs.mkdirSync(roundDir);
                child.execFileSync(sofficeBin, [
                    '-env:UserInstallation=' + profileUrl,
                    '--headless', '--convert-to', 'docx', '--outdir', roundDir, inPath
                ], { stdio: 'ignore', timeout: 120000 });
                const reBytes = fs.readFileSync(path.join(roundDir, item.name + '.docx'));
                const reParsed = await Docx.read(reBytes);
                assert.ok(reParsed.blocks.some((b) => b.type === 'heading' && b.level === 1));
                assert.ok(reParsed.blocks.some((b) => b.type === 'para'));
                assert.ok(Object.keys(reParsed.notes.footnote).length >= 1);
            }
        } finally {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });
}
