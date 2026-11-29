/*
 * Pure chapter-to-XHTML conversion for Plainchant Prose Scribe handoff (P3-01, P3-02, D-005, D-010, D-044).
 * Escapes all writer text for XML 1.0 / XHTML5, strips illegal control characters, and excludes private marks.
 */
(function (root, factory) {
    const Prose = typeof module === 'object' && module.exports ? require('./prose.js') : root.Prose;
    const XmlAst = typeof module === 'object' && module.exports ? require('./xml-ast.js') : root.XmlAst;
    const api = factory(Prose, XmlAst);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.ProseXhtml = api;
})(typeof self !== 'undefined' ? self : this, function (Prose, XmlAst) {
    'use strict';

    const ILLEGAL_XML_CHARS = /[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g;

    function deepFreeze(value) {
        if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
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

    function collectPlainInlines(nodes, out) {
        if (!Array.isArray(nodes)) return;
        nodes.forEach(function (node) {
            if (node.type === 'text' && typeof node.text === 'string') out.push(node.text);
            else if (Array.isArray(node.children)) collectPlainInlines(node.children, out);
        });
    }

    function gapIsConcealed(hidden, start, end) {
        let cursor = start;
        for (const node of hidden) {
            if (node.range.end <= cursor) continue;
            if (node.range.start > cursor) return false;
            cursor = Math.max(cursor, node.range.end);
            if (cursor >= end) return true;
        }
        return cursor >= end;
    }

    function resolveValidFootnotes(chapter, startNumber) {
        const refCounts = new Map();
        const defByLabel = new Map();
        const defCounts = new Map();
        chapter.footnotes.references.forEach(function (ref) {
            refCounts.set(ref.label, (refCounts.get(ref.label) || 0) + 1);
        });
        chapter.footnotes.definitions.forEach(function (def) {
            defCounts.set(def.label, (defCounts.get(def.label) || 0) + 1);
            if (!defByLabel.has(def.label)) defByLabel.set(def.label, def);
        });
        const map = new Map();
        const ordered = [];
        let nextNum = Number.isInteger(startNumber) && startNumber > 0 ? startNumber : 1;
        chapter.footnotes.references.forEach(function (ref) {
            if (map.has(ref.label)) return;
            if (refCounts.get(ref.label) === 1 && defCounts.get(ref.label) === 1) {
                const entry = { num: nextNum++, label: ref.label, definition: defByLabel.get(ref.label) };
                map.set(ref.label, entry);
                ordered.push(entry);
            }
        });
        return { map: map, ordered: ordered };
    }

    function renderInlines(nodes, footnoteMap, noteOptions) {
        const mode = noteOptions && noteOptions.noteMode === 'endnotes' ? 'endnotes' : 'footnotes';
        const notesHref = cleanXmlAttr((noteOptions && noteOptions.notesHref) || 'notes.xhtml');
        return nodes.map(function (node) {
            if (node.type === 'text') return cleanXmlText(node.text);
            if (node.type === 'bold') return '<strong>' + renderInlines(node.children, footnoteMap, noteOptions) + '</strong>';
            if (node.type === 'italic') return '<em>' + renderInlines(node.children, footnoteMap, noteOptions) + '</em>';
            if (node.type === 'footnote-reference') {
                const entry = footnoteMap && footnoteMap.get(node.label);
                if (!entry) return cleanXmlText('[^' + node.label + ']');
                const n = String(entry.num);
                if (mode === 'endnotes') {
                    return '<a epub:type="noteref" role="doc-noteref" class="noteref" href="' +
                        notesHref + '#endnote-' + n + '" id="endref-' + n + '">' + n + '</a>';
                }
                return '<a epub:type="noteref" role="doc-noteref" class="noteref" href="#note-' +
                    n + '" id="ref-' + n + '">' + n + '</a>';
            }
            return '';
        }).join('');
    }

    function renderLineRuns(lines, hidden, footnoteMap, noteOptions) {
        let out = '';
        let lastEnd = null;
        lines.forEach(function (line) {
            if (!line.inlines.length) return;
            const firstStart = line.inlines[0].range.start;
            if (lastEnd !== null && !gapIsConcealed(hidden, lastEnd, firstStart)) out += ' ';
            out += renderInlines(line.inlines, footnoteMap, noteOptions);
            lastEnd = line.inlines[line.inlines.length - 1].range.end;
        });
        return out;
    }

    function chapterBody(chapter, options) {
        if (!chapter || chapter.type !== 'chapter') return { body: '', noteCount: 0, notes: [] };
        const opts = options || {};
        const noteMode = opts.noteMode === 'endnotes' ? 'endnotes' : 'footnotes';
        const chapterHref = String(opts.chapterHref || 'chapter-1.xhtml');
        const hidden = chapter.notes.concat(chapter.boneyards)
            .sort(function (a, b) { return a.range.start - b.range.start; });
        const footnotes = resolveValidFootnotes(chapter, opts.noteStartNumber);
        const out = [];
        const notes = [];

        chapter.blocks.forEach(function (block) {
            if (block.type === 'title') {
                out.push('    <h1>' + renderInlines(block.inlines, footnotes.map, opts) + '</h1>');
            } else if (block.type === 'heading') {
                out.push('    <h' + block.level + '>' + renderInlines(block.inlines, footnotes.map, opts) +
                    '</h' + block.level + '>');
            } else if (block.type === 'paragraph') {
                out.push('    <p>' + renderLineRuns(block.lines, hidden, footnotes.map, opts) + '</p>');
            } else if (block.type === 'quote') {
                out.push('    <blockquote><p>' + renderLineRuns(block.lines, hidden, footnotes.map, opts) +
                    '</p></blockquote>');
            } else if (block.type === 'scene-break') {
                out.push('    <hr/>');
            }
        });

        footnotes.ordered.forEach(function (entry) {
            const n = String(entry.num);
            const bodyHtml = entry.definition.inlines.map(function (seg) {
                return renderInlines(seg, null, null);
            }).join(' ');
            if (noteMode === 'endnotes') {
                notes.push({ num: entry.num, label: entry.label, chapterHref: chapterHref, bodyHtml: bodyHtml });
            } else {
                out.push('    <aside epub:type="footnote" role="doc-footnote" class="footnote" id="note-' + n + '">' +
                    '<p><a href="#ref-' + n + '">' + n + '.</a> ' + bodyHtml + '</p></aside>');
            }
        });

        return { body: out.join('\n'), noteCount: footnotes.ordered.length, notes: notes };
    }

    function chapterToXhtml(chapterOrSource, options) {
        const opts = options || {};
        const chapter = typeof chapterOrSource === 'string'
            ? Prose.parseChapter(chapterOrSource, opts.path || 'chapter.md', opts)
            : chapterOrSource;
        const lang = cleanXmlAttr(opts.language || 'en');
        const cssHref = cleanXmlAttr(opts.cssHref || '../css/book.css');
        const titleParts = [];
        if (chapter && chapter.title) collectPlainInlines(chapter.title.inlines, titleParts);
        const plainTitle = titleParts.join('').trim() || opts.titleFallback || 'Untitled Chapter';
        const rendered = chapterBody(chapter, opts);

        const lines = [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<!DOCTYPE html>',
            '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="' +
                lang + '" lang="' + lang + '">',
            '<head>',
            '  <title>' + cleanXmlText(plainTitle) + '</title>',
            '  <link rel="stylesheet" type="text/css" href="' + cssHref + '"/>',
            '</head>',
            '<body epub:type="bodymatter">',
            '  <section epub:type="chapter">'
        ];
        if (rendered.body) lines.push(rendered.body);
        lines.push('  </section>', '</body>', '</html>', '');

        return deepFreeze({
            xhtml: lines.join('\n'),
            title: plainTitle,
            noteCount: rendered.noteCount,
            notes: rendered.notes,
            diagnostics: chapter ? chapter.diagnostics : [],
            exportBlocking: chapter ? chapter.exportBlocking : true
        });
    }

    function notesDocument(entries, options) {
        const opts = options || {};
        const lang = cleanXmlAttr(opts.language || 'en');
        const cssHref = cleanXmlAttr(opts.cssHref || '../css/book.css');
        const title = String(opts.title || 'Notes');
        const items = (Array.isArray(entries) ? entries : []).map(function (entry) {
            const n = String(entry.num);
            const href = cleanXmlAttr(entry.chapterHref) + '#endref-' + n;
            return '      <li epub:type="endnote" class="endnote" id="endnote-' + n + '">' +
                '<p><a href="' + href + '">' + n + '.</a> ' + entry.bodyHtml + '</p></li>';
        });
        const lines = [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<!DOCTYPE html>',
            '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="' +
                lang + '" lang="' + lang + '">',
            '<head>',
            '  <title>' + cleanXmlText(title) + '</title>',
            '  <link rel="stylesheet" type="text/css" href="' + cssHref + '"/>',
            '</head>',
            '<body epub:type="backmatter">',
            '  <section epub:type="endnotes" role="doc-endnotes" id="notes">',
            '    <h1>' + cleanXmlText(title) + '</h1>',
            '    <ol>'
        ].concat(items, [
            '    </ol>',
            '  </section>',
            '</body>',
            '</html>',
            ''
        ]);
        return lines.join('\n');
    }

    function footnoteDiagnostics(chapter) {
        if (!chapter || !Array.isArray(chapter.diagnostics)) return [];
        return deepFreeze(chapter.diagnostics.filter(function (problem) {
            return typeof problem.code === 'string' && problem.code.startsWith('footnote-');
        }));
    }

    return deepFreeze({
        chapterBody: chapterBody,
        chapterToXhtml: chapterToXhtml,
        notesDocument: notesDocument,
        footnoteDiagnostics: footnoteDiagnostics
    });
});
