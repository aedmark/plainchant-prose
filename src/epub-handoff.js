/*
 * Pure EPUB 3.3 handoff builder for Plainchant Prose -> Plainchant Scribe (P3-03, D-005).
 * Reuses BookTemplate, BookExport, and Zip copied from Scribe commit e2b22186a481afb6b0180d0883ce21d393ae7352.
 * Never modifies source files or touches browser, storage, desktop, or Node APIs.
 */
(function (root, factory) {
    const Prose = typeof module === 'object' && module.exports ? require('./prose.js') : root.Prose;
    const ProseXhtml = typeof module === 'object' && module.exports ? require('./prose-xhtml.js') : root.ProseXhtml;
    const XmlAst = typeof module === 'object' && module.exports ? require('./xml-ast.js') : root.XmlAst;
    const BookTemplate = typeof module === 'object' && module.exports ? require('./book-template.js') : root.BookTemplate;
    const BookExport = typeof module === 'object' && module.exports ? require('./book-export.js') : root.BookExport;
    const api = factory(Prose, ProseXhtml, XmlAst, BookTemplate, BookExport);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.EpubHandoff = api;
})(typeof self !== 'undefined' ? self : this, function (Prose, ProseXhtml, XmlAst, BookTemplate, BookExport) {
    'use strict';

    const SCRIBE_COMPAT_COMMIT = 'd867df4c3edc1a5006686704e995df2c1eea9af4';
    const ILLEGAL_XML_CHARS = /[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g;

    function deepFreeze(value) {
        if (!value || typeof value !== 'object' || ArrayBuffer.isView(value) || Object.isFrozen(value)) return value;
        Object.freeze(value);
        Object.keys(value).forEach(function (key) { deepFreeze(value[key]); });
        return value;
    }

    function cleanXmlText(value) {
        return XmlAst.escapeText(String(value == null ? '' : value).replace(ILLEGAL_XML_CHARS, ''));
    }

    function cleanXmlAttr(value) {
        return XmlAst.escapeAttr(String(value == null ? '' : value).replace(ILLEGAL_XML_CHARS, ''));
    }

    function buildCss() {
        return [
            '/* Plainchant Prose handoff stylesheet (P3-03). */',
            'html, body { margin: 0; padding: 0; }',
            'h1 { margin: 2em 0 1em; }',
            'h2, h3, h4, h5, h6 { margin: 1.5em 0 0.6em; }',
            'p { margin: 0; text-indent: 1.5em; }',
            'h1 + p, h2 + p, h3 + p, hr + p, blockquote + p { text-indent: 0; }',
            'blockquote { margin: 1.2em 2em; }',
            'blockquote p { text-indent: 0; }',
            'hr { border: 0; text-align: center; margin: 1.5em auto; }',
            'hr::before { content: "* * *"; }',
            '.noteref { font-size: 0.78em; vertical-align: super; text-decoration: none; }',
            '.endnote p, .footnote p { text-indent: 0; margin: 0.4em 0; }'
        ].join('\n') + '\n';
    }

    function buildNavXhtml(language, chapterEntries, hasNotes) {
        const lang = cleanXmlAttr(language);
        const tocLines = [];
        let openPart = null;

        function closePart() {
            if (!openPart) return;
            tocLines.push('        </ol>');
            tocLines.push('      </li>');
            openPart = null;
        }

        chapterEntries.forEach(function (item) {
            if (item.part !== openPart) {
                closePart();
                if (item.part) {
                    openPart = item.part;
                    tocLines.push('      <li>');
                    tocLines.push('        <span>' + cleanXmlText(item.part) + '</span>');
                    tocLines.push('        <ol>');
                }
            }
            const indent = openPart ? '          ' : '      ';
            tocLines.push(indent + '<li><a href="' + cleanXmlAttr(item.navHref) + '">' +
                cleanXmlText(item.title) + '</a></li>');
        });
        closePart();
        if (hasNotes) {
            tocLines.push('      <li><a href="text/notes.xhtml">Notes</a></li>');
        }

        const firstHref = chapterEntries[0].navHref;
        const landmarks = [
            '      <li><a epub:type="bodymatter" href="' + cleanXmlAttr(firstHref) + '">Start of content</a></li>'
        ];
        if (hasNotes) {
            landmarks.push('      <li><a epub:type="backmatter" href="text/notes.xhtml">Notes</a></li>');
        }

        return [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<!DOCTYPE html>',
            '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="' +
                lang + '" lang="' + lang + '">',
            '<head>',
            '  <title>Contents</title>',
            '  <link rel="stylesheet" type="text/css" href="css/book.css"/>',
            '</head>',
            '<body>',
            '  <nav epub:type="toc" role="doc-toc" id="toc">',
            '    <h1>Contents</h1>',
            '    <ol>',
            tocLines.join('\n'),
            '    </ol>',
            '  </nav>',
            '  <nav epub:type="landmarks" id="landmarks" hidden="">',
            '    <ol>',
            landmarks.join('\n'),
            '    </ol>',
            '  </nav>',
            '</body>',
            '</html>',
            ''
        ].join('\n');
    }

    function buildOpf(metadata, identifier, modified, chapterEntries, hasNotes) {
        const lang = cleanXmlAttr(metadata.language);
        const metaLines = [
            '    <dc:identifier id="pub-id">' + cleanXmlText(identifier) + '</dc:identifier>',
            '    <dc:title id="title">' + cleanXmlText(metadata.title) + '</dc:title>',
            '    <dc:creator id="creator">' + cleanXmlText(metadata.author) + '</dc:creator>',
            '    <dc:language>' + cleanXmlText(metadata.language) + '</dc:language>',
            '    <meta property="dcterms:modified">' + cleanXmlText(modified) + '</meta>'
        ];
        if (metadata.publishDate) metaLines.push('    <dc:date>' + cleanXmlText(metadata.publishDate) + '</dc:date>');
        if (metadata.publisher) metaLines.push('    <dc:publisher>' + cleanXmlText(metadata.publisher) + '</dc:publisher>');
        if (metadata.series) {
            metaLines.push('    <meta property="belongs-to-collection" id="series">' +
                cleanXmlText(metadata.series) + '</meta>');
        }

        const manifestLines = [
            '    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
            '    <item id="css" href="css/book.css" media-type="text/css"/>'
        ];
        const spineLines = [];
        chapterEntries.forEach(function (item) {
            manifestLines.push('    <item id="' + cleanXmlAttr(item.id) + '" href="' + cleanXmlAttr(item.navHref) +
                '" media-type="application/xhtml+xml"/>');
            spineLines.push('    <itemref idref="' + cleanXmlAttr(item.id) + '"/>');
        });
        if (hasNotes) {
            manifestLines.push('    <item id="notes" href="text/notes.xhtml" media-type="application/xhtml+xml"/>');
            spineLines.push('    <itemref idref="notes"/>');
        }

        return [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id" xml:lang="' +
                lang + '">',
            '  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">',
            metaLines.join('\n'),
            '  </metadata>',
            '  <manifest>',
            manifestLines.join('\n'),
            '  </manifest>',
            '  <spine>',
            spineLines.join('\n'),
            '  </spine>',
            '</package>',
            ''
        ].join('\n');
    }

    function buildFiles(files, options) {
        const opts = options || {};
        const book = Prose.parseBook(files, opts);
        if (book.exportBlocking || !book.chapters.length) {
            const diagnostics = book.diagnostics.slice();
            if (!book.chapters.length && !diagnostics.some(function (d) { return d.exportBlocking; })) {
                diagnostics.push({
                    code: 'book-empty-chapters', severity: 'conflict', path: 'book.txt', exportBlocking: true
                });
            }
            return deepFreeze({
                ok: false,
                code: 'export-blocked',
                diagnostics: diagnostics,
                exportBlocking: true,
                files: null
            });
        }

        const metadata = {
            title: book.metadata.title.value,
            author: book.metadata.author.value,
            language: book.metadata.language.value,
            publishDate: book.metadata.publishDate ? book.metadata.publishDate.value : null,
            publisher: book.metadata.publisher ? book.metadata.publisher.value : null,
            series: book.metadata.series ? book.metadata.series.value : null
        };
        const uuid = opts.uuid || BookTemplate.uuidV4(opts.crypto);
        const identifier = 'urn:uuid:' + uuid;
        const modified = BookTemplate.modifiedStamp(opts.now);

        const epubFiles = {
            mimetype: BookExport.MIMETYPE,
            'META-INF/container.xml': [
                '<?xml version="1.0" encoding="UTF-8"?>',
                '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">',
                '  <rootfiles>',
                '    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>',
                '  </rootfiles>',
                '</container>',
                ''
            ].join('\n'),
            'OEBPS/css/book.css': buildCss()
        };

        const chapterEntries = [];
        const allNotes = [];
        const padWidth = Math.max(2, String(book.chapters.length).length);
        const entryByPath = new Map(book.chapterEntries.map(function (entry) { return [entry.path, entry]; }));

        book.chapters.forEach(function (chapter, idx) {
            const num = String(idx + 1).padStart(padWidth, '0');
            const id = 'chapter-' + num;
            const fileName = id + '.xhtml';
            const navHref = 'text/' + fileName;
            const containerPath = 'OEBPS/' + navHref;
            const converted = ProseXhtml.chapterToXhtml(chapter, {
                language: metadata.language,
                cssHref: '../css/book.css',
                noteMode: 'endnotes',
                notesHref: 'notes.xhtml',
                chapterHref: fileName,
                noteStartNumber: allNotes.length + 1
            });
            epubFiles[containerPath] = converted.xhtml;
            converted.notes.forEach(function (note) { allNotes.push(note); });
            const indexEntry = entryByPath.get(chapter.path);
            chapterEntries.push({
                id: id,
                navHref: navHref,
                containerPath: containerPath,
                title: converted.title,
                part: indexEntry ? indexEntry.part : null
            });
        });

        const hasNotes = allNotes.length > 0;
        if (hasNotes) {
            epubFiles['OEBPS/text/notes.xhtml'] = ProseXhtml.notesDocument(allNotes, {
                language: metadata.language,
                cssHref: '../css/book.css'
            });
        }
        epubFiles['OEBPS/nav.xhtml'] = buildNavXhtml(metadata.language, chapterEntries, hasNotes);
        epubFiles['OEBPS/content.opf'] = buildOpf(metadata, identifier, modified, chapterEntries, hasNotes);

        return deepFreeze({
            ok: true,
            code: 'handoff-ready',
            files: epubFiles,
            fileName: BookExport.fileName(metadata.title),
            metadata: metadata,
            chapterCount: chapterEntries.length,
            noteCount: allNotes.length,
            scribeCommit: SCRIBE_COMPAT_COMMIT,
            diagnostics: book.diagnostics,
            exportBlocking: false
        });
    }

    async function build(files, options) {
        const opts = options || {};
        const built = buildFiles(files, opts);
        if (!built.ok) return built;
        const packed = await BookExport.pack(built.files, {}, { when: opts.when, deflate: opts.deflate });
        return deepFreeze({
            ok: true,
            code: 'handoff-ready',
            bytes: packed.bytes,
            order: packed.order,
            files: built.files,
            fileName: built.fileName,
            metadata: built.metadata,
            chapterCount: built.chapterCount,
            noteCount: built.noteCount,
            scribeCommit: SCRIBE_COMPAT_COMMIT,
            diagnostics: built.diagnostics,
            exportBlocking: false
        });
    }

    return deepFreeze({
        SCRIBE_COMPAT_COMMIT: SCRIBE_COMPAT_COMMIT,
        buildFiles: buildFiles,
        build: build
    });
});
