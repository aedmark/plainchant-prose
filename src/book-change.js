/*
 * Pure binder derivation, index-splice, and multi-file scene-move planner for Plainchant Prose (P2-03, D-002, D-003).
 * Never mutates inputs or touches browser, storage, desktop, or Node APIs.
 */
(function (root, factory) {
    const BookIndex = typeof module === 'object' && module.exports ? require('./book-index.js') : root.BookIndex;
    const Prose = typeof module === 'object' && module.exports ? require('./prose.js') : root.Prose;
    const Splice = typeof module === 'object' && module.exports ? require('./splice.js') : root.Splice;
    const api = factory(BookIndex, Prose, Splice);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.BookChange = api;
})(typeof self !== 'undefined' ? self : this, function (BookIndex, Prose, Splice) {
    'use strict';

    function deepFreeze(value) {
        if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
        Object.freeze(value);
        Object.keys(value).forEach(function (key) { deepFreeze(value[key]); });
        return value;
    }

    function refusal(code, message) {
        return deepFreeze({ ok: false, code: code, message: message, changes: [] });
    }

    function isResearchPath(path) {
        return typeof path === 'string' && path.split('/')[0].toLowerCase() === 'research';
    }

    function binder(files, options) {
        const sourceMap = files && typeof files === 'object' ? files : {};
        const hasIndex = Object.prototype.hasOwnProperty.call(sourceMap, 'book.txt') &&
            typeof sourceMap['book.txt'] === 'string';
        const indexSource = hasIndex ? sourceMap['book.txt'] : '';
        const index = BookIndex.read(indexSource, options);
        const diagnostics = index.diagnostics.slice();
        if (!hasIndex) {
            diagnostics.push({ code: 'book-index-missing', severity: 'conflict', path: 'book.txt', exportBlocking: true });
        }
        const items = [];
        const indexedPaths = new Set();

        index.orderItems.forEach(function (entry) {
            if (entry.type === 'part') {
                items.push({
                    id: entry.id,
                    type: 'part',
                    title: entry.title,
                    range: entry.range,
                    chapters: entry.chapters.slice()
                });
                return;
            }
            const hasFile = Object.prototype.hasOwnProperty.call(sourceMap, entry.path);
            const readable = hasFile && typeof sourceMap[entry.path] === 'string';
            if (entry.valid && entry.indexed) indexedPaths.add(entry.path);
            let chapter = null;
            if (entry.valid && entry.indexed && readable) {
                chapter = Prose.parseChapter(sourceMap[entry.path], entry.path, options);
                chapter.diagnostics.forEach(function (problem) { diagnostics.push(problem); });
            } else if (entry.valid && entry.indexed && !hasFile) {
                diagnostics.push({
                    code: 'chapter-missing',
                    severity: 'conflict',
                    path: 'book.txt',
                    exportBlocking: true,
                    range: entry.range
                });
            } else if (entry.valid && entry.indexed && !readable) {
                diagnostics.push({
                    code: 'chapter-unreadable',
                    severity: 'conflict',
                    path: 'book.txt',
                    exportBlocking: true,
                    range: entry.range
                });
            }
            const scenes = chapter ? chapter.scenes.map(function (scene, idx) {
                return {
                    index: idx,
                    chapterPath: entry.path,
                    range: scene.range,
                    breakRange: scene.breakRange,
                    synopsis: scene.synopsis ? scene.synopsis.text : null,
                    hasPrintableContent: scene.hasPrintableContent,
                    label: scene.synopsis ? scene.synopsis.text : 'Scene ' + (idx + 1)
                };
            }) : [];
            items.push({
                id: entry.id,
                type: 'chapter',
                path: entry.path,
                part: entry.part,
                range: entry.range,
                valid: entry.valid,
                indexed: entry.indexed,
                missing: entry.valid && entry.indexed && !hasFile,
                title: chapter && chapter.title ? chapter.title.text : entry.path,
                scenes: scenes,
                diagnostics: chapter ? chapter.diagnostics.slice() : []
            });
        });

        const unlisted = Object.keys(sourceMap).filter(function (filePath) {
            return filePath !== 'book.txt' && filePath.endsWith('.md') && !isResearchPath(filePath) &&
                !indexedPaths.has(filePath) && typeof sourceMap[filePath] === 'string';
        }).sort();
        unlisted.forEach(function (filePath) {
            diagnostics.push({ code: 'chapter-unlisted', severity: 'conflict', path: filePath, exportBlocking: true });
        });

        const tooLarge = index.diagnostics.some(function (problem) { return problem.code === 'source-too-large'; });
        const unknownOrdered = index.unknownLines.some(function (line) {
            return line.block === 'ordered' && line.range.start >= index.orderRange.start &&
                line.range.end <= index.orderRange.end;
        });

        return deepFreeze({
            type: 'binder',
            index: index,
            items: items,
            unlisted: unlisted,
            diagnostics: diagnostics,
            canReorderIndex: hasIndex && !tooLarge && !unknownOrdered && index.orderItems.length > 1
        });
    }

    function planIndexReorder(files, orderedIds, options, label, focus) {
        const sourceMap = files && typeof files === 'object' ? files : {};
        if (!Object.prototype.hasOwnProperty.call(sourceMap, 'book.txt') || typeof sourceMap['book.txt'] !== 'string') {
            return refusal('book-index-missing', 'The book index is missing.');
        }
        const source = sourceMap['book.txt'];
        const index = BookIndex.read(source, options);
        const reordered = BookIndex.reorder(source, index, orderedIds);
        if (!reordered.ok) return refusal(reordered.code, reordered.message);
        if (!reordered.edits.length) return refusal(reordered.code, reordered.message);
        const after = Splice.apply(source, reordered.edits);
        return deepFreeze({
            ok: true,
            code: 'index-move-ready',
            kind: 'index-reorder',
            label: label || 'Reorder book index',
            changes: [{
                path: 'book.txt',
                role: 'index',
                before: source,
                after: after,
                edits: reordered.edits
            }],
            focus: focus || { type: 'index', path: 'book.txt' }
        });
    }

    function planIndexMove(files, itemId, direction, options) {
        if (direction !== 'up' && direction !== 'down') {
            return refusal('index-move-direction-invalid', 'Move direction must be up or down.');
        }
        const sourceMap = files && typeof files === 'object' ? files : {};
        if (!Object.prototype.hasOwnProperty.call(sourceMap, 'book.txt') || typeof sourceMap['book.txt'] !== 'string') {
            return refusal('book-index-missing', 'The book index is missing.');
        }
        const source = sourceMap['book.txt'];
        const index = BookIndex.read(source, options);
        const orderItems = index.orderItems;
        const pos = orderItems.findIndex(function (item) { return item.id === itemId; });
        if (pos === -1) return refusal('index-item-missing', 'The selected item is no longer in book.txt.');
        const item = orderItems[pos];
        const ids = orderItems.map(function (entry) { return entry.id; });

        if (item.type === 'chapter-entry') {
            const targetPos = direction === 'up' ? pos - 1 : pos + 1;
            if (targetPos < 0 || targetPos >= ids.length) {
                return refusal('index-move-boundary', 'This chapter is already at the edge of the book.');
            }
            const moved = ids.splice(pos, 1)[0];
            ids.splice(targetPos, 0, moved);
            return planIndexReorder(sourceMap, ids, options, 'Move chapter ' + item.path + ' ' + direction, {
                type: 'chapter',
                path: item.path
            });
        }

        let blockEnd = pos + 1;
        while (blockEnd < orderItems.length && orderItems[blockEnd].type !== 'part') blockEnd++;
        if (direction === 'up') {
            if (pos === 0) return refusal('index-move-boundary', 'This part is already first.');
            let prevStart = pos - 1;
            while (prevStart > 0 && orderItems[prevStart].type !== 'part') prevStart--;
            const block = ids.slice(pos, blockEnd);
            const nextIds = ids.slice(0, prevStart).concat(block, ids.slice(prevStart, pos), ids.slice(blockEnd));
            return planIndexReorder(sourceMap, nextIds, options, 'Move part ' + (item.title || 'Part') + ' up', {
                type: 'part',
                title: item.title
            });
        }

        if (blockEnd >= orderItems.length) return refusal('index-move-boundary', 'This part is already last.');
        let nextEnd = blockEnd + 1;
        while (nextEnd < orderItems.length && orderItems[nextEnd].type !== 'part') nextEnd++;
        const block = ids.slice(pos, blockEnd);
        const nextIds = ids.slice(0, pos).concat(ids.slice(blockEnd, nextEnd), block, ids.slice(nextEnd));
        return planIndexReorder(sourceMap, nextIds, options, 'Move part ' + (item.title || 'Part') + ' down', {
            type: 'part',
            title: item.title
        });
    }

    function chapterProblem(chapter) {
        const blockingCodes = new Set([
            'source-too-large', 'chapter-title-missing', 'chapter-title-empty', 'note-unclosed', 'boneyard-unclosed'
        ]);
        return chapter.diagnostics.find(function (problem) { return blockingCodes.has(problem.code); }) || null;
    }

    function straddlesBoundary(chapter, boundary) {
        const nodes = chapter.notes.concat(chapter.boneyards, chapter.footnotes.definitions);
        return nodes.some(function (node) {
            return node.range.start < boundary && node.range.end > boundary;
        });
    }

    function validateChapterForMove(chapter) {
        const problem = chapterProblem(chapter);
        if (problem) {
            return refusal('scene-move-chapter-invalid',
                'Fix ' + problem.code + ' in ' + chapter.path + ' before moving scenes.');
        }
        for (let i = 1; i < chapter.scenes.length; i++) {
            const boundary = chapter.scenes[i].range.start;
            if (straddlesBoundary(chapter, boundary)) {
                return refusal('scene-move-straddling-mark',
                    'A note, boneyard, or footnote definition crosses a scene break in ' + chapter.path + '.');
            }
        }
        return null;
    }

    function sceneBodyStart(source, scene) {
        if (!scene.breakRange) return scene.range.start;
        const afterBreak = scene.breakRange.end;
        if (source.startsWith('\r\n', afterBreak)) return afterBreak + 2;
        if (source.charAt(afterBreak) === '\n') return afterBreak + 1;
        return afterBreak;
    }

    function extractSceneBody(source, scene) {
        const start = sceneBodyStart(source, scene);
        let body = source.slice(start, scene.range.end);
        if (!scene.synopsis) body = body.replace(/^(?:[ \t]*\r?\n)+/, '');
        body = body.replace(/(?:\r?\n[ \t]*)+$/, '');
        return { body: body, hasSynopsis: Boolean(scene.synopsis) };
    }

    function normalizeEol(text, targetEol) {
        return text.replace(/\r?\n/g, targetEol);
    }

    function formatScene(part, isFirst, eol) {
        const body = normalizeEol(part.body, eol);
        if (isFirst) {
            if (!body) return '';
            return (part.hasSynopsis ? '' : eol) + body + eol;
        }
        if (!body) return '* * *' + eol;
        return '* * *' + eol + (part.hasSynopsis ? body : eol + body) + eol;
    }

    function joinFormattedScenes(parts, firstIsPositionZero, eol) {
        let out = '';
        for (let i = 0; i < parts.length; i++) {
            const isFirst = firstIsPositionZero && i === 0;
            const formatted = formatScene(parts[i], isFirst, eol);
            if (i > 0 && out.length > 0 && formatted.length > 0) out += eol;
            out += formatted;
        }
        return out;
    }

    function isEmptyPlaceholderScene(source, chapter) {
        if (chapter.scenes.length !== 1) return false;
        const scene = chapter.scenes[0];
        if (scene.synopsis || scene.hasPrintableContent || scene.breakRange) return false;
        return extractSceneBody(source, scene).body === '';
    }

    function planWithinChapterSceneMove(source, chapter, fromIdx, toIdx) {
        const eol = chapter.lineEnding || '\n';
        const scenes = chapter.scenes;
        const minIdx = Math.min(fromIdx, toIdx);
        const maxIdx = Math.max(fromIdx, toIdx);
        const parts = scenes.slice(minIdx, maxIdx + 1).map(function (scene) {
            return extractSceneBody(source, scene);
        });
        const moved = parts.splice(fromIdx - minIdx, 1)[0];
        parts.splice(toIdx - minIdx, 0, moved);

        let replacement = joinFormattedScenes(parts, minIdx === 0, eol);
        const spanStart = scenes[minIdx].range.start;
        const spanEnd = scenes[maxIdx].range.end;
        if (minIdx > 0 && spanStart > 0 && replacement.length > 0) {
            // Ensure a blank line precedes the first spliced scene break when following an untouched scene.
            const prevTail = source.slice(Math.max(0, spanStart - 4), spanStart);
            if (!/\r?\n[ \t]*\r?\n$/.test(prevTail)) {
                replacement = (prevTail.endsWith('\n') ? '' : eol) + eol + replacement;
            }
        }
        if (maxIdx < scenes.length - 1 && replacement.length > 0) {
            replacement += eol;
        }
        const edit = { start: spanStart, end: spanEnd, text: replacement };
        const after = Splice.apply(source, [edit]);
        const verified = Prose.parseChapter(after, chapter.path);
        if (verified.scenes.length !== scenes.length) {
            return refusal('scene-move-verification-failed', 'Scene move verification failed in ' + chapter.path + '.');
        }
        return deepFreeze({
            ok: true,
            code: 'scene-move-ready',
            kind: 'scene-move',
            label: 'Move scene in ' + (chapter.title ? chapter.title.text : chapter.path),
            changes: [{
                path: chapter.path,
                role: 'chapter',
                before: source,
                after: after,
                edits: [edit]
            }],
            focus: { type: 'scene', path: chapter.path, sceneIndex: toIdx }
        });
    }

    function planRemoveSceneFromChapter(source, chapter, fromIdx) {
        const eol = chapter.lineEnding || '\n';
        const scenes = chapter.scenes;
        let edit;
        if (fromIdx === 0 && scenes.length === 1) {
            edit = { start: scenes[0].range.start, end: scenes[0].range.end, text: '' };
        } else if (fromIdx === 0) {
            const nextPart = extractSceneBody(source, scenes[1]);
            let replacement = formatScene(nextPart, true, eol);
            if (scenes.length > 2 && replacement.length > 0) replacement += eol;
            edit = { start: scenes[0].range.start, end: scenes[1].range.end, text: replacement };
        } else if (fromIdx === scenes.length - 1) {
            // Trim trailing blank lines left behind before the removed final scene break.
            let trimStart = scenes[fromIdx].range.start;
            const before = source.slice(0, trimStart);
            const trailingBlank = /(?:\r?\n[ \t]*)+$/.exec(before);
            if (trailingBlank) trimStart -= trailingBlank[0].length;
            const keepNewline = trimStart > 0 ? eol : '';
            edit = { start: trimStart, end: scenes[fromIdx].range.end, text: keepNewline };
        } else {
            edit = { start: scenes[fromIdx].range.start, end: scenes[fromIdx].range.end, text: '' };
        }
        const after = Splice.apply(source, [edit]);
        const verified = Prose.parseChapter(after, chapter.path);
        const expectedCount = scenes.length === 1 ? 1 : scenes.length - 1;
        if (verified.scenes.length !== expectedCount) {
            return refusal('scene-move-verification-failed', 'Source chapter verification failed for ' + chapter.path + '.');
        }
        return { path: chapter.path, role: 'chapter', before: source, after: after, edits: [edit] };
    }

    function planInsertSceneIntoChapter(source, chapter, toIdx, part) {
        const eol = chapter.lineEnding || '\n';
        const scenes = chapter.scenes;
        const edits = [];
        let resultingIndex = toIdx;

        if (toIdx === 0 && isEmptyPlaceholderScene(source, chapter)) {
            const titleMissingNewline = chapter.title && source.length === chapter.title.range.end;
            const prefix = titleMissingNewline ? eol : '';
            const formatted = formatScene(part, true, eol);
            edits.push({
                start: titleMissingNewline ? chapter.title.range.end : scenes[0].range.start,
                end: scenes[0].range.end,
                text: prefix + formatted
            });
            resultingIndex = 0;
        } else if (toIdx === 0) {
            const existingFirst = extractSceneBody(source, scenes[0]);
            let replacement = joinFormattedScenes([part, existingFirst], true, eol);
            if (scenes.length > 1 && replacement.length > 0) replacement += eol;
            edits.push({ start: scenes[0].range.start, end: scenes[0].range.end, text: replacement });
            resultingIndex = 0;
        } else if (toIdx < scenes.length) {
            const insertAt = scenes[toIdx].range.start;
            const prevTail = source.slice(Math.max(0, insertAt - 4), insertAt);
            const prefix = /\r?\n[ \t]*\r?\n$/.test(prevTail) ? '' : (prevTail.endsWith('\n') ? eol : eol + eol);
            const formatted = formatScene(part, false, eol);
            edits.push({ start: insertAt, end: insertAt, text: prefix + formatted + eol });
            resultingIndex = toIdx;
        } else {
            const insertAt = source.length;
            const prevTail = source.slice(Math.max(0, insertAt - 4), insertAt);
            const prefix = /\r?\n[ \t]*\r?\n$/.test(prevTail) ? '' : (prevTail.endsWith('\n') ? eol : eol + eol);
            const formatted = formatScene(part, false, eol);
            edits.push({ start: insertAt, end: insertAt, text: prefix + formatted });
            resultingIndex = scenes.length;
        }

        const after = Splice.apply(source, edits);
        const verified = Prose.parseChapter(after, chapter.path);
        const expectedCount = (toIdx === 0 && isEmptyPlaceholderScene(source, chapter)) ? 1 : scenes.length + 1;
        if (verified.scenes.length !== expectedCount) {
            return refusal('scene-move-verification-failed', 'Target chapter verification failed for ' + chapter.path + '.');
        }
        return {
            change: { path: chapter.path, role: 'chapter', before: source, after: after, edits: edits },
            resultingIndex: resultingIndex
        };
    }

    function planSceneMove(files, fromPath, fromSceneIndex, toPath, toSceneIndex, options) {
        const sourceMap = files && typeof files === 'object' ? files : {};
        if (typeof fromPath !== 'string' || typeof sourceMap[fromPath] !== 'string') {
            return refusal('scene-move-source-missing', 'The source chapter is missing.');
        }
        if (typeof toPath !== 'string' || typeof sourceMap[toPath] !== 'string') {
            return refusal('scene-move-target-missing', 'The target chapter is missing.');
        }
        const fromSource = sourceMap[fromPath];
        const fromChapter = Prose.parseChapter(fromSource, fromPath, options);
        const fromError = validateChapterForMove(fromChapter);
        if (fromError) return fromError;

        if (!Number.isInteger(fromSceneIndex) || fromSceneIndex < 0 || fromSceneIndex >= fromChapter.scenes.length) {
            return refusal('scene-move-index-out-of-range', 'The source scene index is out of range.');
        }

        if (fromPath === toPath) {
            if (!Number.isInteger(toSceneIndex) || toSceneIndex < 0 || toSceneIndex >= fromChapter.scenes.length) {
                return refusal('scene-move-index-out-of-range', 'The target scene index is out of range.');
            }
            if (fromSceneIndex === toSceneIndex) {
                return refusal('scene-move-unchanged', 'The scene is already in that position.');
            }
            return planWithinChapterSceneMove(fromSource, fromChapter, fromSceneIndex, toSceneIndex);
        }

        const toSource = sourceMap[toPath];
        const toChapter = Prose.parseChapter(toSource, toPath, options);
        const toError = validateChapterForMove(toChapter);
        if (toError) return toError;

        if (!Number.isInteger(toSceneIndex) || toSceneIndex < 0 || toSceneIndex > toChapter.scenes.length) {
            return refusal('scene-move-index-out-of-range', 'The target scene index is out of range.');
        }

        const part = extractSceneBody(fromSource, fromChapter.scenes[fromSceneIndex]);
        const removed = planRemoveSceneFromChapter(fromSource, fromChapter, fromSceneIndex);
        if (removed.ok === false) return removed;
        const inserted = planInsertSceneIntoChapter(toSource, toChapter, toSceneIndex, part);
        if (inserted.ok === false) return inserted;

        return deepFreeze({
            ok: true,
            code: 'scene-move-ready',
            kind: 'scene-move',
            label: 'Move scene to ' + (toChapter.title ? toChapter.title.text : toPath),
            changes: [removed, inserted.change],
            focus: { type: 'scene', path: toPath, sceneIndex: inserted.resultingIndex }
        });
    }

    function planSceneStep(files, fromPath, fromSceneIndex, direction, options) {
        if (direction !== 'up' && direction !== 'down') {
            return refusal('scene-move-direction-invalid', 'Move direction must be up or down.');
        }
        const model = binder(files, options);
        const chapters = model.items.filter(function (item) {
            return item.type === 'chapter' && item.valid && item.indexed && !item.missing;
        });
        const chapIdx = chapters.findIndex(function (item) { return item.path === fromPath; });
        if (chapIdx === -1) return refusal('scene-move-source-missing', 'The source chapter is not in the book order.');
        const chapter = chapters[chapIdx];
        if (!Number.isInteger(fromSceneIndex) || fromSceneIndex < 0 || fromSceneIndex >= chapter.scenes.length) {
            return refusal('scene-move-index-out-of-range', 'The scene index is out of range.');
        }

        if (direction === 'up') {
            if (fromSceneIndex > 0) {
                return planSceneMove(files, fromPath, fromSceneIndex, fromPath, fromSceneIndex - 1, options);
            }
            if (chapIdx === 0) return refusal('scene-move-boundary', 'This scene is already first in the book.');
            const prevChapter = chapters[chapIdx - 1];
            return planSceneMove(files, fromPath, 0, prevChapter.path, prevChapter.scenes.length, options);
        }

        if (fromSceneIndex + 1 < chapter.scenes.length) {
            return planSceneMove(files, fromPath, fromSceneIndex, fromPath, fromSceneIndex + 1, options);
        }
        if (chapIdx + 1 >= chapters.length) {
            return refusal('scene-move-boundary', 'This scene is already last in the book.');
        }
        const nextChapter = chapters[chapIdx + 1];
        return planSceneMove(files, fromPath, fromSceneIndex, nextChapter.path, 0, options);
    }

    function apply(files, plan) {
        if (!plan || !plan.ok || !Array.isArray(plan.changes) || !plan.changes.length) {
            const problem = new Error((plan && plan.message) || 'The book change plan is not valid.');
            problem.code = (plan && plan.code) || 'book-change-invalid';
            throw problem;
        }
        const next = Object.assign({}, files || {});
        plan.changes.forEach(function (change) {
            if (next[change.path] !== change.before) {
                const problem = new Error('The source for ' + change.path + ' changed before applying the plan.');
                problem.code = 'book-change-stale';
                throw problem;
            }
            const applied = Splice.apply(next[change.path], change.edits);
            if (applied !== change.after) {
                const problem = new Error('The applied splice for ' + change.path + ' did not match the planned result.');
                problem.code = 'book-change-mismatch';
                throw problem;
            }
            next[change.path] = applied;
        });
        return next;
    }

    function invert(plan) {
        if (!plan || !plan.ok || !Array.isArray(plan.changes)) {
            return refusal('book-change-invalid', 'Only a valid plan can be inverted.');
        }
        return deepFreeze({
            ok: true,
            code: plan.code,
            kind: plan.kind,
            label: 'Undo: ' + (plan.label || 'book change'),
            changes: plan.changes.map(function (change) {
                return {
                    path: change.path,
                    role: change.role,
                    before: change.after,
                    after: change.before,
                    edits: [{ start: 0, end: change.after.length, text: change.before }]
                };
            }),
            focus: plan.focus || null
        });
    }

    return deepFreeze({
        binder: binder,
        planIndexReorder: planIndexReorder,
        planIndexMove: planIndexMove,
        planSceneMove: planSceneMove,
        planSceneStep: planSceneStep,
        apply: apply,
        invert: invert
    });
});
