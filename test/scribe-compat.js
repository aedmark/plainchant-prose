/*
 * Cross-Zone compatibility suite for Plainchant Prose -> Plainchant Scribe (P3-05, D-005, D-006).
 * Inspects and loads sibling Plainchant Scribe modules read-only without modifying the sibling repository.
 */
const assert = require('assert/strict');
const child = require('child_process');
const fs = require('fs');
const path = require('path');

const Prose = require('../src/prose.js');
const ProseXhtml = require('../src/prose-xhtml.js');
const XmlAst = require('../src/xml-ast.js');
const BookTemplate = require('../src/book-template.js');
const BookExport = require('../src/book-export.js');
const Zip = require('../src/zip.js');
const EpubHandoff = require('../src/epub-handoff.js');
const { novelFixture, nonfictionFixture } = require('./handoff-fixtures.js');

globalThis.Prose = Prose;
globalThis.ProseXhtml = ProseXhtml;
globalThis.XmlAst = XmlAst;
globalThis.BookTemplate = BookTemplate;
globalThis.BookExport = BookExport;
globalThis.Zip = Zip;

const scribeRepo = process.env.SCRIBE_REPO || path.resolve(__dirname, '..', '..', 'plainchant-scribe');

async function main() {
    if (!fs.existsSync(path.join(scribeRepo, 'src', 'epub.js'))) {
        console.log('  skip scribe-compat: not run (Plainchant Scribe repository not found at ' + scribeRepo + ')');
        return;
    }

    const commit = child.execFileSync('git', ['-C', scribeRepo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    assert.equal(commit, EpubHandoff.SCRIBE_COMPAT_COMMIT,
        'Scribe commit ' + commit + ' differs from pinned ' + EpubHandoff.SCRIBE_COMPAT_COMMIT);

    const ScribeXmlAst = require(path.join(scribeRepo, 'src', 'xml-ast.js'));
    const ScribeBook = require(path.join(scribeRepo, 'src', 'book.js'));
    const ScribeNav = require(path.join(scribeRepo, 'src', 'nav.js'));
    const ScribeXhtml = require(path.join(scribeRepo, 'src', 'xhtml.js'));
    const ScribeBookNotes = require(path.join(scribeRepo, 'src', 'book-notes.js'));
    const ScribeBookExport = require(path.join(scribeRepo, 'src', 'book-export.js'));
    const ScribeEpub = require(path.join(scribeRepo, 'src', 'epub.js'));

    const fixtures = [
        { name: 'novel', files: novelFixture(), expectedParts: 2, expectedChapters: 3, expectedNotes: 2 },
        { name: 'nonfiction', files: nonfictionFixture(), expectedParts: 0, expectedChapters: 2, expectedNotes: 1 }
    ];

    let epubcheckJar = process.env.EPUBCHECK_JAR || null;
    if (!epubcheckJar) {
        const candidate = path.join(scribeRepo, '.tools', 'epubcheck-5.4.0', 'epubcheck.jar');
        if (fs.existsSync(candidate)) epubcheckJar = candidate;
    }

    for (const fx of fixtures) {
        const handoff = await EpubHandoff.build(fx.files, {
            uuid: '33333333-3333-4333-8333-333333333333',
            now: '2026-11-28T12:00:00Z'
        });
        assert.equal(handoff.ok, true, fx.name + ' handoff failed');

        const imported = await ScribeEpub.read(handoff.bytes);
        const bookRead = ScribeBook.read(imported.entries);
        assert.equal(bookRead.problems.filter((p) => p.severity === 'error').length, 0,
            fx.name + ' Scribe Book.read errors');
        const navRead = ScribeNav.read(imported.entries, bookRead.model);
        assert.equal(navRead.problems.filter((p) => p.severity === 'error').length, 0,
            fx.name + ' Scribe Nav.read errors');

        for (const [entryPath, text] of Object.entries(imported.entries)) {
            if (!entryPath.endsWith('.xhtml')) continue;
            assert.equal(ScribeXhtml.check(text, { path: entryPath }).problems.length, 0,
                fx.name + ' Scribe Xhtml.check failed on ' + entryPath);
            assert.ok(!/\[\[|\/\*|= Mara waits|= The letter/.test(text),
                fx.name + ' leaked private mark into ' + entryPath);
        }

        assert.ok(ScribeBookNotes.notesDoc(imported.entries), fx.name + ' Scribe did not recognize notes.xhtml');
        const renumbered = ScribeBookNotes.renumber(imported.entries, 'endnotes');
        const reexported = await ScribeBookExport.pack(renumbered, imported.binaries, {
            when: new Date('2026-11-28T12:00:00Z')
        });
        const reimported = await ScribeEpub.read(reexported.bytes);
        const reBook = ScribeBook.read(reimported.entries).model;
        assert.equal(reBook.metadata.title, handoff.metadata.title);
        assert.ok(reBook.metadata.creators.some((c) => c.value === handoff.metadata.author),
            fx.name + ' missing author in Scribe re-export');
        assert.equal(reBook.metadata.language, handoff.metadata.language);

        const reNav = ScribeNav.read(reimported.entries, reBook).nav;
        assert.ok(reNav && reNav.toc && reNav.toc.entries.length >= 1, fx.name + ' missing TOC after Scribe export');
        if (fx.expectedParts > 0) {
            const partItems = reNav.toc.entries.filter((it) => it.children && it.children.length > 0);
            assert.equal(partItems.length, fx.expectedParts, fx.name + ' part count changed in Scribe export');
        }

        const allChapters = Object.keys(reimported.entries)
            .filter((p) => /^OEBPS\/text\/chapter-/.test(p))
            .map((p) => reimported.entries[p])
            .join('\n');
        assert.ok(allChapters.includes('<h1>'), fx.name + ' missing h1 after Scribe export');
        assert.ok(allChapters.includes('<strong>') || allChapters.includes('<em>'), fx.name + ' missing emphasis after Scribe export');
        assert.ok(allChapters.includes('<blockquote>'), fx.name + ' missing blockquote after Scribe export');
        if (fx.name === 'novel') assert.ok(allChapters.includes('<hr/>'), 'novel missing scene break <hr/> after Scribe export');
        assert.ok(allChapters.includes('epub:type="noteref"'), fx.name + ' missing noteref after Scribe export');

        const notesAst = ScribeXmlAst.parse(reimported.entries['OEBPS/text/notes.xhtml']);
        assert.equal(notesAst.wellFormed, true);
        const endnotes = notesAst.elements.filter((el) => el.local === 'li' &&
            String(ScribeXmlAst.getAttr(el, 'class') || '').includes('endnote'));
        assert.equal(endnotes.length, fx.expectedNotes, fx.name + ' endnote count changed after Scribe export');

        if (epubcheckJar) {
            const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'prose-scribe-compat-'));
            try {
                const epubFile = path.join(tmp, fx.name + '.epub');
                const repFile = path.join(tmp, fx.name + '.json');
                fs.writeFileSync(epubFile, reexported.bytes);
                try { child.execFileSync('java', ['-jar', epubcheckJar, epubFile, '--json', repFile], { stdio: 'ignore' }); }
                catch (e) {}
                const report = JSON.parse(fs.readFileSync(repFile, 'utf8'));
                assert.deepEqual(report.messages, [], fx.name + ' re-exported EPUB failed EPUBCheck');
            } finally {
                fs.rmSync(tmp, { recursive: true, force: true });
            }
        }
        console.log('  ok   scribe-compat: ' + fx.name + ' imported into Scribe (' + commit.slice(0, 8) + ') and survived re-export');
    }
    if (!epubcheckJar) console.log('  note scribe-compat: EPUBCheck not run on Scribe re-export (no jar)');
}

main().catch((err) => {
    console.error('  FAIL scribe-compat:', err);
    process.exitCode = 1;
});
