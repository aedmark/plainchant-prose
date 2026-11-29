/*
 * Pure minimal OOXML (.docx) manuscript exporter for Plainchant Prose (P4-06, D-051).
 * Uses only Prose, XmlAst, and Zip; never modifies source files or touches browser/storage/Node APIs.
 */
(function (root, factory) {
    const Prose = typeof module === 'object' && module.exports ? require('./prose.js') : root.Prose;
    const XmlAst = typeof module === 'object' && module.exports ? require('./xml-ast.js') : root.XmlAst;
    const Zip = typeof module === 'object' && module.exports ? require('./zip.js') : root.Zip;
    const api = factory(Prose, XmlAst, Zip);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.DocxExport = api;
})(typeof self !== 'undefined' ? self : this, function (Prose, XmlAst, Zip) {
    'use strict';

    const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const PKG_REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
    const CT_NS = 'http://schemas.openxmlformats.org/package/2006/content-types';
    const CP_NS = 'http://schemas.openxmlformats.org/package/2006/metadata/core-properties';
    const DC_NS = 'http://purl.org/dc/elements/1.1/';
    const DCTERMS_NS = 'http://purl.org/dc/terms/';
    const XSI_NS = 'http://www.w3.org/2001/XMLSchema-instance';
    const ILLEGAL_XML_CHARS = /[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g;

    const OOXML_SCOPE = Object.freeze({
        parts: Object.freeze([
            '[Content_Types].xml',
            '_rels/.rels',
            'docProps/core.xml',
            'word/_rels/document.xml.rels',
            'word/styles.xml',
            'word/document.xml',
            'word/footnotes.xml'
        ]),
        features: Object.freeze([
            'metadata', 'title-page', 'parts', 'headings-1-to-6',
            'paragraphs', 'bold', 'italic', 'blockquotes', 'scene-breaks', 'footnotes'
        ]),
        excluded: Object.freeze(['notes', 'synopses', 'boneyards', 'unlisted-chapters', 'research'])
    });

    function deepFreeze(value) {
        if (!value || typeof value !== 'object' || ArrayBuffer.isView(value) || Object.isFrozen(value)) return value;
        Object.freeze(value);
        Object.keys(value).forEach(function (key) { deepFreeze(value[key]); });
        return value;
    }

    function cleanText(value) {
        return XmlAst.escapeText(String(value == null ? '' : value).replace(ILLEGAL_XML_CHARS, ''));
    }

    function cleanAttr(value) {
        return XmlAst.escapeAttr(String(value == null ? '' : value).replace(ILLEGAL_XML_CHARS, ''));
    }

    function metaValue(entry) {
        if (!entry) return '';
        if (typeof entry === 'string') return entry;
        return typeof entry.value === 'string' ? entry.value : '';
    }

    function fileName(metadata) {
        const raw = metaValue(metadata && metadata.title);
        const slug = raw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
        return (slug || 'manuscript') + '.docx';
    }

    function renderRuns(inlines, fmt, footnoteIdByLabel) {
        if (!Array.isArray(inlines)) return '';
        let xml = '';
        for (const node of inlines) {
            if (node.type === 'text' && typeof node.text === 'string') {
                if (!node.text) continue;
                const rPr = (fmt.b || fmt.i)
                    ? '<w:rPr>' + (fmt.b ? '<w:b/>' : '') + (fmt.i ? '<w:i/>' : '') + '</w:rPr>'
                    : '';
                xml += '<w:r>' + rPr + '<w:t xml:space="preserve">' + cleanText(node.text) + '</w:t></w:r>';
            } else if (node.type === 'italic') {
                xml += renderRuns(node.children, { b: fmt.b, i: true }, footnoteIdByLabel);
            } else if (node.type === 'bold') {
                xml += renderRuns(node.children, { b: true, i: fmt.i }, footnoteIdByLabel);
            } else if (node.type === 'footnote-reference' && footnoteIdByLabel && footnoteIdByLabel.has(node.label)) {
                const fnId = footnoteIdByLabel.get(node.label);
                xml += '<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr>' +
                    '<w:footnoteReference w:id="' + fnId + '"/></w:r>';
            } else if (Array.isArray(node.children)) {
                xml += renderRuns(node.children, fmt, footnoteIdByLabel);
            }
        }
        return xml;
    }

    function renderLineInlines(lines, footnoteIdByLabel) {
        if (!Array.isArray(lines)) return '';
        let xml = '';
        for (let i = 0; i < lines.length; i++) {
            if (i > 0) xml += '<w:r><w:t xml:space="preserve"> </w:t></w:r>';
            xml += renderRuns(lines[i].inlines, { b: false, i: false }, footnoteIdByLabel);
        }
        return xml;
    }

    function paragraphXml(styleId, innerXml, pPrExtra) {
        const pPr = (styleId ? '<w:pStyle w:val="' + cleanAttr(styleId) + '"/>' : '') + (pPrExtra || '');
        return '<w:p>' + (pPr ? '<w:pPr>' + pPr + '</w:pPr>' : '') + innerXml + '</w:p>';
    }

    function buildContentTypes(hasFootnotes) {
        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
            '<Types xmlns="' + CT_NS + '">\n' +
            '  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n' +
            '  <Default Extension="xml" ContentType="application/xml"/>\n' +
            '  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>\n' +
            '  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>\n' +
            (hasFootnotes
                ? '  <Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/>\n'
                : '') +
            '  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>\n' +
            '</Types>\n';
    }

    function buildRootRels() {
        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
            '<Relationships xmlns="' + PKG_REL_NS + '">\n' +
            '  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>\n' +
            '  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>\n' +
            '</Relationships>\n';
    }

    function buildDocumentRels(hasFootnotes) {
        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
            '<Relationships xmlns="' + PKG_REL_NS + '">\n' +
            '  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>\n' +
            (hasFootnotes
                ? '  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes" Target="footnotes.xml"/>\n'
                : '') +
            '</Relationships>\n';
    }

    function buildCoreXml(metadata, isoDate) {
        const meta = metadata || {};
        const title = cleanText(metaValue(meta.title) || 'Untitled');
        const creator = cleanText(metaValue(meta.author) || 'Unknown');
        const lang = cleanText(metaValue(meta.language) || 'en');
        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
            '<cp:coreProperties xmlns:cp="' + CP_NS + '" xmlns:dc="' + DC_NS + '" xmlns:dcterms="' + DCTERMS_NS + '" xmlns:xsi="' + XSI_NS + '">\n' +
            '  <dc:title>' + title + '</dc:title>\n' +
            '  <dc:creator>' + creator + '</dc:creator>\n' +
            '  <dc:language>' + lang + '</dc:language>\n' +
            '  <dcterms:created xsi:type="dcterms:W3CDTF">' + cleanText(isoDate) + '</dcterms:created>\n' +
            '  <dcterms:modified xsi:type="dcterms:W3CDTF">' + cleanText(isoDate) + '</dcterms:modified>\n' +
            '</cp:coreProperties>\n';
    }

    function buildStylesXml(language) {
        const lang = cleanAttr(language || 'en');
        const headings = [
            { id: 'Heading1', name: 'heading 1', lvl: 0, sz: 32, before: 480, after: 240, pageBreak: true },
            { id: 'Heading2', name: 'heading 2', lvl: 1, sz: 28, before: 360, after: 120, pageBreak: false },
            { id: 'Heading3', name: 'heading 3', lvl: 2, sz: 26, before: 280, after: 100, pageBreak: false },
            { id: 'Heading4', name: 'heading 4', lvl: 3, sz: 24, before: 240, after: 80, pageBreak: false },
            { id: 'Heading5', name: 'heading 5', lvl: 4, sz: 24, before: 200, after: 80, pageBreak: false },
            { id: 'Heading6', name: 'heading 6', lvl: 5, sz: 24, before: 200, after: 80, pageBreak: false }
        ].map(function (h) {
            return '  <w:style w:type="paragraph" w:styleId="' + h.id + '">\n' +
                '    <w:name w:val="' + h.name + '"/>\n' +
                '    <w:basedOn w:val="Normal"/>\n' +
                '    <w:next w:val="Normal"/>\n' +
                '    <w:pPr>\n' +
                (h.pageBreak ? '      <w:pageBreakBefore/>\n' : '') +
                '      <w:keepNext/>\n' +
                '      <w:spacing w:before="' + h.before + '" w:after="' + h.after + '" w:line="288" w:lineRule="auto"/>\n' +
                '      <w:ind w:firstLine="0"/>\n' +
                '      <w:outlineLvl w:val="' + h.lvl + '"/>\n' +
                '    </w:pPr>\n' +
                '    <w:rPr><w:b/><w:sz w:val="' + h.sz + '"/><w:szCs w:val="' + h.sz + '"/></w:rPr>\n' +
                '  </w:style>';
        }).join('\n');

        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
            '<w:styles xmlns:w="' + W_NS + '">\n' +
            '  <w:docDefaults>\n' +
            '    <w:rPrDefault><w:rPr>\n' +
            '      <w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>\n' +
            '      <w:sz w:val="24"/><w:szCs w:val="24"/>\n' +
            '      <w:lang w:val="' + lang + '"/>\n' +
            '    </w:rPr></w:rPrDefault>\n' +
            '    <w:pPrDefault><w:pPr>\n' +
            '      <w:spacing w:after="0" w:line="480" w:lineRule="auto"/>\n' +
            '    </w:pPr></w:pPrDefault>\n' +
            '  </w:docDefaults>\n' +
            '  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">\n' +
            '    <w:name w:val="Normal"/>\n' +
            '    <w:pPr><w:ind w:firstLine="720"/></w:pPr>\n' +
            '  </w:style>\n' +
            '  <w:style w:type="paragraph" w:styleId="Title">\n' +
            '    <w:name w:val="Title"/>\n' +
            '    <w:basedOn w:val="Normal"/>\n' +
            '    <w:pPr><w:jc w:val="center"/><w:ind w:firstLine="0"/><w:spacing w:before="2400" w:after="240"/></w:pPr>\n' +
            '    <w:rPr><w:b/><w:sz w:val="40"/><w:szCs w:val="40"/></w:rPr>\n' +
            '  </w:style>\n' +
            '  <w:style w:type="paragraph" w:styleId="Subtitle">\n' +
            '    <w:name w:val="Subtitle"/>\n' +
            '    <w:basedOn w:val="Normal"/>\n' +
            '    <w:pPr><w:jc w:val="center"/><w:ind w:firstLine="0"/><w:spacing w:after="240"/></w:pPr>\n' +
            '    <w:rPr><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr>\n' +
            '  </w:style>\n' +
            headings + '\n' +
            '  <w:style w:type="paragraph" w:styleId="Quote">\n' +
            '    <w:name w:val="Quote"/>\n' +
            '    <w:basedOn w:val="Normal"/>\n' +
            '    <w:pPr><w:ind w:left="720" w:right="720" w:firstLine="0"/><w:spacing w:before="120" w:after="120" w:line="360" w:lineRule="auto"/></w:pPr>\n' +
            '  </w:style>\n' +
            '  <w:style w:type="paragraph" w:styleId="SceneBreak">\n' +
            '    <w:name w:val="Scene Break"/>\n' +
            '    <w:basedOn w:val="Normal"/>\n' +
            '    <w:pPr><w:jc w:val="center"/><w:ind w:firstLine="0"/><w:spacing w:before="240" w:after="240"/></w:pPr>\n' +
            '  </w:style>\n' +
            '  <w:style w:type="paragraph" w:styleId="FootnoteText">\n' +
            '    <w:name w:val="footnote text"/>\n' +
            '    <w:basedOn w:val="Normal"/>\n' +
            '    <w:pPr><w:ind w:firstLine="0"/><w:spacing w:after="60" w:line="240" w:lineRule="auto"/></w:pPr>\n' +
            '    <w:rPr><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr>\n' +
            '  </w:style>\n' +
            '  <w:style w:type="character" w:styleId="FootnoteReference">\n' +
            '    <w:name w:val="footnote reference"/>\n' +
            '    <w:rPr><w:vertAlign w:val="superscript"/></w:rPr>\n' +
            '  </w:style>\n' +
            '</w:styles>\n';
    }

    function buildFootnotesXml(footnotes) {
        const items = footnotes.map(function (fn) {
            const runs = renderLineInlines(fn.segments.map(function (seg) { return { inlines: seg }; }), null);
            return '  <w:footnote w:id="' + fn.id + '">\n' +
                '    ' + paragraphXml('FootnoteText',
                '<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r>' +
                '<w:r><w:t xml:space="preserve"> </w:t></w:r>' + runs) + '\n' +
                '  </w:footnote>';
        }).join('\n');

        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
            '<w:footnotes xmlns:w="' + W_NS + '">\n' +
            '  <w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote>\n' +
            '  <w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>\n' +
            items + '\n' +
            '</w:footnotes>\n';
    }

    function collectChapterFootnotes(chapter, footnotesOut) {
        const idByLabel = new Map();
        if (!chapter || !chapter.footnotes) return idByLabel;
        const refCounts = new Map();
        const defCounts = new Map();
        const defByLabel = new Map();
        chapter.footnotes.references.forEach(function (ref) {
            refCounts.set(ref.label, (refCounts.get(ref.label) || 0) + 1);
        });
        chapter.footnotes.definitions.forEach(function (def) {
            defCounts.set(def.label, (defCounts.get(def.label) || 0) + 1);
            if (!defByLabel.has(def.label)) defByLabel.set(def.label, def);
        });
        chapter.footnotes.references.forEach(function (ref) {
            if (!idByLabel.has(ref.label) && refCounts.get(ref.label) === 1 && defCounts.get(ref.label) === 1) {
                const id = footnotesOut.length + 1;
                const def = defByLabel.get(ref.label);
                idByLabel.set(ref.label, id);
                footnotesOut.push({ id: id, segments: def.inlines });
            }
        });
        return idByLabel;
    }

    function buildDocumentXml(book, footnotesOut) {
        const body = [];
        const meta = book.metadata || {};
        const title = metaValue(meta.title) || 'Untitled';
        const author = metaValue(meta.author) || 'Unknown';

        body.push(paragraphXml('Title', '<w:r><w:t xml:space="preserve">' + cleanText(title) + '</w:t></w:r>'));
        body.push(paragraphXml('Subtitle', '<w:r><w:t xml:space="preserve">' + cleanText(author) + '</w:t></w:r>'));
        body.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');

        const partByPath = new Map();
        (book.chapterEntries || []).forEach(function (entry) {
            if (entry.valid && entry.indexed && entry.part) partByPath.set(entry.path, entry.part);
        });

        let currentPart = null;
        for (const chapter of book.chapters) {
            const partTitle = partByPath.get(chapter.path) || null;
            if (partTitle && partTitle !== currentPart) {
                currentPart = partTitle;
                body.push(paragraphXml('Heading1', '<w:r><w:t xml:space="preserve">' + cleanText(partTitle) + '</w:t></w:r>'));
            }

            const fnMap = collectChapterFootnotes(chapter, footnotesOut);
            if (chapter.title) {
                body.push(paragraphXml('Heading1', renderRuns(chapter.title.inlines, { b: false, i: false }, fnMap)));
            }

            let noIndentNext = true;
            for (const scene of chapter.scenes) {
                for (const block of scene.blocks) {
                    if (block.type === 'heading') {
                        const lvl = Math.min(6, Math.max(2, block.level || 2));
                        body.push(paragraphXml('Heading' + lvl, renderRuns(block.inlines, { b: false, i: false }, fnMap)));
                        noIndentNext = true;
                    } else if (block.type === 'scene-break') {
                        body.push(paragraphXml('SceneBreak', '<w:r><w:t>* * *</w:t></w:r>'));
                        noIndentNext = true;
                    } else if (block.type === 'quote') {
                        body.push(paragraphXml('Quote', renderLineInlines(block.lines, fnMap)));
                        noIndentNext = true;
                    } else if (block.type === 'paragraph') {
                        const runs = renderLineInlines(block.lines, fnMap);
                        body.push(paragraphXml('Normal', runs, noIndentNext ? '<w:ind w:firstLine="0"/>' : ''));
                        noIndentNext = false;
                    }
                }
            }
        }

        body.push('<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>');

        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
            '<w:document xmlns:w="' + W_NS + '" xmlns:r="' + R_NS + '">\n' +
            '  <w:body>\n' +
            body.map(function (line) { return '    ' + line; }).join('\n') + '\n' +
            '  </w:body>\n' +
            '</w:document>\n';
    }

    function buildFiles(files, options) {
        const opts = options && typeof options === 'object' ? options : {};
        const book = Prose.parseBook(files);
        if (book.exportBlocking || !book.chapters.length) {
            return deepFreeze({
                ok: false,
                diagnostics: book.diagnostics,
                exportBlocking: true,
                message: !book.chapters.length
                    ? 'Book has no ordered chapters to export.'
                    : 'Fix export-blocking problems before exporting.'
            });
        }

        const footnotes = [];
        const documentXml = buildDocumentXml(book, footnotes);
        const hasFootnotes = footnotes.length > 0;
        const isoDate = (opts.now instanceof Date ? opts.now : new Date()).toISOString().replace(/\.\d{3}Z$/, 'Z');

        const parts = [
            { path: '[Content_Types].xml', data: buildContentTypes(hasFootnotes) },
            { path: '_rels/.rels', data: buildRootRels() },
            { path: 'docProps/core.xml', data: buildCoreXml(book.metadata, isoDate) },
            { path: 'word/_rels/document.xml.rels', data: buildDocumentRels(hasFootnotes) },
            { path: 'word/styles.xml', data: buildStylesXml(metaValue(book.metadata && book.metadata.language) || 'en') },
            { path: 'word/document.xml', data: documentXml }
        ];
        if (hasFootnotes) parts.push({ path: 'word/footnotes.xml', data: buildFootnotesXml(footnotes) });

        return deepFreeze({
            ok: true,
            fileName: fileName(book.metadata),
            parts: parts,
            chapterCount: book.chapters.length,
            footnoteCount: footnotes.length,
            diagnostics: book.diagnostics
        });
    }

    function build(files, options) {
        const built = buildFiles(files, options);
        if (!built.ok) return built;
        const opts = options && typeof options === 'object' ? options : {};
        const when = opts.now instanceof Date ? opts.now : new Date();
        const bytes = Zip.build(built.parts, when);
        return deepFreeze({
            ok: true,
            fileName: built.fileName,
            bytes: bytes,
            chapterCount: built.chapterCount,
            footnoteCount: built.footnoteCount,
            diagnostics: built.diagnostics
        });
    }

    return deepFreeze({
        OOXML_SCOPE: OOXML_SCOPE,
        fileName: fileName,
        buildFiles: buildFiles,
        build: build
    });
});
