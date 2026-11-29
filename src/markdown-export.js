/*
 * Pure combined Markdown manuscript exporter for Plainchant Prose (P4-05, D-050).
 * Excludes notes, synopses, and boneyards unless explicitly opted in; never modifies source files.
 */
(function (root, factory) {
    const Prose = typeof module === 'object' && module.exports ? require('./prose.js') : root.Prose;
    const api = factory(Prose);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.MarkdownExport = api;
})(typeof self !== 'undefined' ? self : this, function (Prose) {
    'use strict';

    const DEFAULT_OPTIONS = Object.freeze({
        includeNotes: false,
        includeSynopses: false,
        includeBoneyards: false
    });

    function deepFreeze(value) {
        if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
        Object.freeze(value);
        Object.keys(value).forEach(function (key) { deepFreeze(value[key]); });
        return value;
    }

    function metaValue(entry) {
        if (!entry) return '';
        if (typeof entry === 'string') return entry;
        return typeof entry.value === 'string' ? entry.value : '';
    }

    function fileName(metadata) {
        const raw = metaValue(metadata && metadata.title);
        const slug = raw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
        return (slug || 'manuscript') + '.md';
    }

    function yamlScalar(value) {
        return JSON.stringify(String(value == null ? '' : value).replace(/[\x00-\x1f\x7f]/g, ' ').trim());
    }

    function buildFrontMatter(metadata) {
        const meta = metadata || {};
        const lines = [
            '---',
            'title: ' + yamlScalar(metaValue(meta.title) || 'Untitled'),
            'author: ' + yamlScalar(metaValue(meta.author) || 'Unknown'),
            'language: ' + yamlScalar(metaValue(meta.language) || 'en')
        ];
        const publishDate = metaValue(meta.publishDate);
        const publisher = metaValue(meta.publisher);
        const series = metaValue(meta.series);
        if (publishDate) lines.push('date: ' + yamlScalar(publishDate));
        if (publisher) lines.push('publisher: ' + yamlScalar(publisher));
        if (series) lines.push('series: ' + yamlScalar(series));
        lines.push('---');
        return lines.join('\n');
    }

    function applyRemoval(text, start, end) {
        let lineStart = start;
        while (lineStart > 0 && (text.charAt(lineStart - 1) === ' ' || text.charAt(lineStart - 1) === '\t')) {
            lineStart--;
        }
        const atLineStart = lineStart === 0 || text.charAt(lineStart - 1) === '\n';

        let lineEnd = end;
        while (lineEnd < text.length && (text.charAt(lineEnd) === ' ' || text.charAt(lineEnd) === '\t')) {
            lineEnd++;
        }
        let afterNewline = lineEnd;
        if (afterNewline < text.length && text.charAt(afterNewline) === '\r') afterNewline++;
        if (afterNewline < text.length && text.charAt(afterNewline) === '\n') afterNewline++;
        const atLineEnd = lineEnd === text.length || afterNewline > lineEnd;

        if (atLineStart && atLineEnd) {
            return text.slice(0, lineStart) + text.slice(afterNewline);
        }
        let out = text.slice(0, start) + text.slice(end);
        if (start > 0 && out.charAt(start - 1) === ' ' && out.charAt(start) === ' ') {
            out = out.slice(0, start) + out.slice(start + 1);
        }
        return out;
    }

    function stripAndRelabelChapter(source, chapter, options, nextFootnoteNumber) {
        const ops = [];
        if (!options.includeNotes && Array.isArray(chapter.notes)) {
            chapter.notes.forEach(function (note) {
                ops.push({ start: note.range.start, end: note.range.end, kind: 'remove' });
            });
        }
        if (!options.includeBoneyards && Array.isArray(chapter.boneyards)) {
            chapter.boneyards.forEach(function (boneyard) {
                ops.push({ start: boneyard.range.start, end: boneyard.range.end, kind: 'remove' });
            });
        }
        if (!options.includeSynopses && Array.isArray(chapter.scenes)) {
            chapter.scenes.forEach(function (scene) {
                if (scene.synopsis) {
                    ops.push({ start: scene.synopsis.range.start, end: scene.synopsis.range.end, kind: 'remove' });
                }
            });
        }

        let footnoteCount = 0;
        let nextNum = nextFootnoteNumber;
        if (chapter.footnotes) {
            const refCounts = new Map();
            const defCounts = new Map();
            const refByLabel = new Map();
            const defByLabel = new Map();
            chapter.footnotes.references.forEach(function (ref) {
                refCounts.set(ref.label, (refCounts.get(ref.label) || 0) + 1);
                if (!refByLabel.has(ref.label)) refByLabel.set(ref.label, ref);
            });
            chapter.footnotes.definitions.forEach(function (def) {
                defCounts.set(def.label, (defCounts.get(def.label) || 0) + 1);
                if (!defByLabel.has(def.label)) defByLabel.set(def.label, def);
            });
            chapter.footnotes.references.forEach(function (ref) {
                if (refCounts.get(ref.label) === 1 && defCounts.get(ref.label) === 1) {
                    const def = defByLabel.get(ref.label);
                    const num = nextNum++;
                    footnoteCount++;
                    ops.push({ start: ref.range.start, end: ref.range.end, kind: 'replace', text: '[^' + num + ']' });
                    ops.push({ start: def.labelRange.start, end: def.labelRange.end, kind: 'replace', text: String(num) });
                }
            });
        }

        ops.sort(function (a, b) { return b.start - a.start || b.end - a.end; });
        const filtered = [];
        let minStart = Infinity;
        for (const op of ops) {
            if (op.end <= minStart) {
                filtered.push(op);
                minStart = op.start;
            }
        }

        let out = source;
        for (const op of filtered) {
            if (op.kind === 'replace') {
                out = out.slice(0, op.start) + op.text + out.slice(op.end);
            } else {
                out = applyRemoval(out, op.start, op.end);
            }
        }

        if (out.charAt(0) === '\uFEFF') out = out.slice(1);
        out = out.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');

        return { text: out, nextFootnoteNumber: nextNum, footnoteCount: footnoteCount };
    }

    function build(files, options) {
        const opts = options && typeof options === 'object' ? options : {};
        const resolvedOptions = {
            includeNotes: Boolean(opts.includeNotes),
            includeSynopses: Boolean(opts.includeSynopses),
            includeBoneyards: Boolean(opts.includeBoneyards)
        };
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

        const partByPath = new Map();
        (book.chapterEntries || []).forEach(function (entry) {
            if (entry.valid && entry.indexed && entry.part) {
                partByPath.set(entry.path, entry.part);
            }
        });

        const sections = [buildFrontMatter(book.metadata)];
        let currentPart = null;
        let nextFootnoteNumber = 1;
        let totalFootnotes = 0;

        for (const chapter of book.chapters) {
            const partTitle = partByPath.get(chapter.path) || null;
            if (partTitle && partTitle !== currentPart) {
                currentPart = partTitle;
                sections.push('# ' + partTitle);
            }
            const res = stripAndRelabelChapter(files[chapter.path], chapter, resolvedOptions, nextFootnoteNumber);
            nextFootnoteNumber = res.nextFootnoteNumber;
            totalFootnotes += res.footnoteCount;
            if (res.text) sections.push(res.text);
        }

        return deepFreeze({
            ok: true,
            fileName: fileName(book.metadata),
            markdown: sections.join('\n\n') + '\n',
            chapterCount: book.chapters.length,
            footnoteCount: totalFootnotes,
            options: resolvedOptions,
            diagnostics: book.diagnostics
        });
    }

    return deepFreeze({
        DEFAULT_OPTIONS: DEFAULT_OPTIONS,
        fileName: fileName,
        build: build
    });
});
