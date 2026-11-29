/*
 * Pure multi-file book versions, retention, scene-aware comparison, and restore planning (P4-03, D-048).
 * Never mutates inputs or touches browser, storage, desktop, or Node APIs.
 */
(function (root, factory) {
    const StoreSchema = typeof module === 'object' && module.exports ? require('./store-schema.js') : root.StoreSchema;
    const BookIndex = typeof module === 'object' && module.exports ? require('./book-index.js') : root.BookIndex;
    const Prose = typeof module === 'object' && module.exports ? require('./prose.js') : root.Prose;
    const Stats = typeof module === 'object' && module.exports ? require('./stats.js') : root.Stats;
    const api = factory(StoreSchema, BookIndex, Prose, Stats);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.BookVersions = api;
})(typeof self !== 'undefined' ? self : this, function (StoreSchema, BookIndex, Prose, Stats) {
    'use strict';

    const MIN = 60 * 1000;
    const HOUR = 60 * MIN;
    const DAY = 24 * HOUR;
    const AUTO_EVERY = 10 * MIN;
    const MAX_AUTO_VERSIONS = 100;
    const MAX_DIFF_LINES = 200;
    const WORD_RE = new RegExp(Stats.WORD_PATTERN, 'gu');

    function deepFreeze(value) {
        if (!value || typeof value !== 'object' || Object.isFrozen(value) || ArrayBuffer.isView(value)) return value;
        if (typeof Blob !== 'undefined' && value instanceof Blob) return value;
        const proto = Object.getPrototypeOf(value);
        if (proto !== Object.prototype && proto !== Array.prototype && proto !== null) return value;
        Object.freeze(value);
        Object.keys(value).forEach(function (key) { deepFreeze(value[key]); });
        return value;
    }

    function makeRecord(book, id, now, extra) {
        if (!book || typeof book.id !== 'string' || !book.id || !Number.isSafeInteger(book.revision) || book.revision < 0) {
            throw new Error('A book version requires a valid book id and revision.');
        }
        if (typeof id !== 'string' || !id || !Number.isSafeInteger(now) || now < 0) {
            throw new Error('A book version requires a valid id and timestamp.');
        }
        const record = { id: id, bookId: book.id, revision: book.revision, takenAt: now };
        const more = extra || {};
        if (typeof more.name === 'string' && more.name.trim()) record.name = more.name.trim().slice(0, 500);
        if (typeof more.note === 'string' && more.note.trim()) record.note = more.note.trim().slice(0, 5000);
        return deepFreeze(record);
    }

    function due(book, latestVersion, now) {
        if (!book || book.deletedAt !== undefined && book.deletedAt !== null) return false;
        if (!Number.isSafeInteger(book.revision) || !Number.isSafeInteger(now) || now < 0) return false;
        if (!latestVersion) return book.revision > 0;
        if (latestVersion.revision === book.revision) return false;
        return now - latestVersion.takenAt >= AUTO_EVERY;
    }

    function retentionSlot(version, now) {
        const age = Math.max(0, now - version.takenAt);
        if (age < HOUR) return 'v' + version.id;
        if (age < DAY) return 'h' + Math.floor(version.takenAt / HOUR);
        if (age < 30 * DAY) return 'd' + Math.floor(version.takenAt / DAY);
        return 'm' + Math.floor(version.takenAt / (30 * DAY));
    }

    function prune(versions, now) {
        if (!Array.isArray(versions) || !Number.isSafeInteger(now)) return deepFreeze([]);
        const unnamed = versions.filter(function (v) {
            return v && !(typeof v.name === 'string' && v.name.trim());
        }).slice().sort(function (a, b) {
            return b.takenAt - a.takenAt || b.revision - a.revision;
        });
        const taken = Object.create(null);
        const drop = [];
        let kept = 0;
        for (const v of unnamed) {
            const key = retentionSlot(v, now);
            if (taken[key] || kept >= MAX_AUTO_VERSIONS) {
                drop.push(v.id);
            } else {
                taken[key] = true;
                kept++;
            }
        }
        return deepFreeze(drop);
    }

    function splitLines(text) {
        return String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    }

    function diffLines(baseText, targetText) {
        const a = splitLines(baseText);
        const b = splitLines(targetText);
        let prefix = 0;
        while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
        let suffix = 0;
        while (suffix < a.length - prefix && suffix < b.length - prefix &&
            a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++;

        const midA = a.slice(prefix, a.length - suffix);
        const midB = b.slice(prefix, b.length - suffix);
        const ops = [];

        if (prefix > 0) ops.push({ type: 'context', text: a[prefix - 1] });

        if (midA.length * midB.length <= 200000) {
            const rows = midA.length + 1;
            const cols = midB.length + 1;
            const dp = new Int32Array(rows * cols);
            for (let i = midA.length - 1; i >= 0; i--) {
                for (let j = midB.length - 1; j >= 0; j--) {
                    dp[i * cols + j] = midA[i] === midB[j]
                        ? dp[(i + 1) * cols + (j + 1)] + 1
                        : Math.max(dp[(i + 1) * cols + j], dp[i * cols + (j + 1)]);
                }
            }
            let i = 0;
            let j = 0;
            while (i < midA.length && j < midB.length) {
                if (midA[i] === midB[j]) {
                    ops.push({ type: 'context', text: midA[i] });
                    i++;
                    j++;
                } else if (dp[(i + 1) * cols + j] >= dp[i * cols + (j + 1)]) {
                    ops.push({ type: 'remove', text: midA[i++] });
                } else {
                    ops.push({ type: 'add', text: midB[j++] });
                }
            }
            while (i < midA.length) ops.push({ type: 'remove', text: midA[i++] });
            while (j < midB.length) ops.push({ type: 'add', text: midB[j++] });
        } else {
            for (const line of midA) ops.push({ type: 'remove', text: line });
            for (const line of midB) ops.push({ type: 'add', text: line });
        }

        if (suffix > 0) ops.push({ type: 'context', text: a[a.length - suffix] });

        let addedCount = 0;
        let removedCount = 0;
        for (const op of ops) {
            if (op.type === 'add') addedCount++;
            else if (op.type === 'remove') removedCount++;
        }
        const truncated = ops.length > MAX_DIFF_LINES;
        return deepFreeze({
            lines: truncated ? ops.slice(0, MAX_DIFF_LINES) : ops,
            addedCount: addedCount,
            removedCount: removedCount,
            truncated: truncated
        });
    }

    function tokenize(text) {
        const set = new Set();
        const matches = String(text || '').toLowerCase().match(WORD_RE);
        if (matches) {
            for (const token of matches) set.add(token);
        }
        return set;
    }

    function jaccard(setA, setB) {
        if (!setA.size && !setB.size) return 1;
        if (!setA.size || !setB.size) return 0;
        let intersection = 0;
        setA.forEach(function (item) { if (setB.has(item)) intersection++; });
        const union = setA.size + setB.size - intersection;
        return union > 0 ? intersection / union : 0;
    }

    function collectPrintableText(nodes, out) {
        if (!Array.isArray(nodes)) return;
        for (const node of nodes) {
            if (node.type === 'text' && typeof node.text === 'string') out.push(node.text);
            else if (Array.isArray(node.children)) collectPrintableText(node.children, out);
        }
    }

    function sceneExcerpt(scene, maxLen) {
        if (!scene || !Array.isArray(scene.blocks)) return '';
        const parts = [];
        for (const block of scene.blocks) {
            if (block.type === 'heading' && Array.isArray(block.inlines)) {
                collectPrintableText(block.inlines, parts);
            } else if ((block.type === 'paragraph' || block.type === 'quote') && Array.isArray(block.lines)) {
                for (const line of block.lines) collectPrintableText(line.inlines, parts);
            }
            if (parts.join(' ').length >= maxLen) break;
        }
        const text = parts.join(' ').replace(/\s+/g, ' ').trim();
        return text.length > maxLen ? text.slice(0, maxLen - 1) + '\u2026' : text;
    }

    function extractScenes(source, path) {
        const chapter = Prose.parseChapter(source, path || 'chapter.md');
        const counts = Stats.countChapter(chapter);
        const scenes = chapter.scenes.map(function (scene, index) {
            const firstBlock = scene.blocks && scene.blocks[0];
            const bodyStart = firstBlock && firstBlock.type === 'scene-break' ? firstBlock.range.end : scene.range.start;
            const rawText = source.slice(bodyStart, scene.range.end).replace(/^\s+|\s+$/g, '');
            const excerpt = sceneExcerpt(scene, 96);
            return {
                index: index,
                synopsis: scene.synopsis ? scene.synopsis.text : '',
                excerpt: excerpt,
                words: counts.scenes[index] ? counts.scenes[index].words : 0,
                rawText: rawText,
                tokens: tokenize(rawText)
            };
        });
        return {
            title: chapter.title ? chapter.title.text : (path || ''),
            words: counts.words,
            scenes: scenes
        };
    }

    function compareChapterScenes(baseText, targetText, path) {
        const base = extractScenes(baseText, path);
        const target = extractScenes(targetText, path);
        const usedBase = new Set();
        const matchedTarget = new Map();

        // 1. Exact text matches.
        target.scenes.forEach(function (tScene) {
            const exactSameIndex = base.scenes[tScene.index];
            if (exactSameIndex && !usedBase.has(exactSameIndex.index) && exactSameIndex.rawText === tScene.rawText) {
                usedBase.add(exactSameIndex.index);
                matchedTarget.set(tScene.index, { base: exactSameIndex, status: 'unchanged' });
                return;
            }
            for (const bScene of base.scenes) {
                if (!usedBase.has(bScene.index) && bScene.rawText === tScene.rawText) {
                    usedBase.add(bScene.index);
                    matchedTarget.set(tScene.index, { base: bScene, status: 'moved' });
                    return;
                }
            }
        });

        // 2. Identical non-empty synopsis matches.
        target.scenes.forEach(function (tScene) {
            if (matchedTarget.has(tScene.index) || !tScene.synopsis) return;
            for (const bScene of base.scenes) {
                if (!usedBase.has(bScene.index) && bScene.synopsis === tScene.synopsis) {
                    usedBase.add(bScene.index);
                    matchedTarget.set(tScene.index, { base: bScene, status: 'modified' });
                    return;
                }
            }
        });

        // 3. Greedy token-similarity matches for modified scenes.
        const candidates = [];
        target.scenes.forEach(function (tScene) {
            if (matchedTarget.has(tScene.index)) return;
            base.scenes.forEach(function (bScene) {
                if (usedBase.has(bScene.index)) return;
                const score = jaccard(bScene.tokens, tScene.tokens);
                if (score >= 0.25) candidates.push({ bIndex: bScene.index, tIndex: tScene.index, score: score });
            });
        });
        candidates.sort(function (a, b) { return b.score - a.score || a.tIndex - b.tIndex || a.bIndex - b.bIndex; });
        for (const pair of candidates) {
            if (matchedTarget.has(pair.tIndex) || usedBase.has(pair.bIndex)) continue;
            usedBase.add(pair.bIndex);
            matchedTarget.set(pair.tIndex, { base: base.scenes[pair.bIndex], status: 'modified' });
        }

        // Order output by target scenes, inserting removed base scenes after their preceding matched anchor.
        const removedAfter = new Map();
        let lastMatchedTargetIdx = -1;
        base.scenes.forEach(function (bScene) {
            if (usedBase.has(bScene.index)) {
                matchedTarget.forEach(function (entry, tIdx) {
                    if (entry.base.index === bScene.index) lastMatchedTargetIdx = tIdx;
                });
                return;
            }
            const bucket = removedAfter.get(lastMatchedTargetIdx) || [];
            bucket.push({
                status: 'removed',
                baseIndex: bScene.index,
                targetIndex: null,
                synopsis: bScene.synopsis,
                excerpt: bScene.excerpt,
                baseWords: bScene.words,
                targetWords: 0,
                wordDelta: -bScene.words,
                hunks: null
            });
            removedAfter.set(lastMatchedTargetIdx, bucket);
        });

        const scenesOut = [];
        if (removedAfter.has(-1)) scenesOut.push.apply(scenesOut, removedAfter.get(-1));
        target.scenes.forEach(function (tScene) {
            const match = matchedTarget.get(tScene.index);
            if (!match) {
                scenesOut.push({
                    status: 'added',
                    baseIndex: null,
                    targetIndex: tScene.index,
                    synopsis: tScene.synopsis,
                    excerpt: tScene.excerpt,
                    baseWords: 0,
                    targetWords: tScene.words,
                    wordDelta: tScene.words,
                    hunks: null
                });
            } else {
                const bScene = match.base;
                scenesOut.push({
                    status: match.status,
                    baseIndex: bScene.index,
                    targetIndex: tScene.index,
                    synopsis: tScene.synopsis || bScene.synopsis,
                    excerpt: tScene.excerpt || bScene.excerpt,
                    baseWords: bScene.words,
                    targetWords: tScene.words,
                    wordDelta: tScene.words - bScene.words,
                    hunks: match.status === 'modified' ? diffLines(bScene.rawText, tScene.rawText) : null
                });
            }
            if (removedAfter.has(tScene.index)) scenesOut.push.apply(scenesOut, removedAfter.get(tScene.index));
        });

        return deepFreeze({
            path: path || '',
            baseTitle: base.title,
            targetTitle: target.title,
            titleChanged: base.title !== target.title,
            baseWords: base.words,
            targetWords: target.words,
            wordDelta: target.words - base.words,
            scenes: scenesOut
        });
    }

    function orderedPaths(baseMap, targetMap) {
        const allPaths = Array.from(new Set(Array.from(baseMap.keys()).concat(Array.from(targetMap.keys()))));
        const rank = new Map();
        let nextRank = 0;
        if (baseMap.has('book.txt') || targetMap.has('book.txt')) rank.set('book.txt', nextRank++);

        function addIndexOrder(file) {
            if (!file || file.kind !== 'text' || typeof file.text !== 'string') return;
            for (const entry of BookIndex.read(file.text).chapterEntries) {
                if (entry.valid && entry.indexed && !rank.has(entry.path)) rank.set(entry.path, nextRank++);
            }
        }
        addIndexOrder(targetMap.get('book.txt'));
        addIndexOrder(baseMap.get('book.txt'));

        return allPaths.sort(function (a, b) {
            const ra = rank.has(a) ? rank.get(a) : Number.MAX_SAFE_INTEGER;
            const rb = rank.has(b) ? rank.get(b) : Number.MAX_SAFE_INTEGER;
            if (ra !== rb) return ra - rb;
            const resA = a.startsWith('research/') ? 1 : 0;
            const resB = b.startsWith('research/') ? 1 : 0;
            if (resA !== resB) return resA - resB;
            return a.localeCompare(b);
        });
    }

    function compareBooks(baseFiles, targetFiles) {
        const baseMap = new Map((baseFiles || []).map(function (f) { return [f.path, f]; }));
        const targetMap = new Map((targetFiles || []).map(function (f) { return [f.path, f]; }));
        const paths = orderedPaths(baseMap, targetMap);

        let added = 0;
        let removed = 0;
        let modified = 0;
        let unchanged = 0;
        let wordDelta = 0;
        const files = [];

        for (const path of paths) {
            const base = baseMap.get(path) || null;
            const target = targetMap.get(path) || null;
            const sample = target || base;
            const role = sample.role;
            const kind = sample.kind;
            let status;
            if (!base) { status = 'added'; added++; }
            else if (!target) { status = 'removed'; removed++; }
            else if (StoreSchema.sameFile(base, target)) { status = 'unchanged'; unchanged++; }
            else { status = 'modified'; modified++; }

            let chapterDiff = null;
            let lineDiff = null;
            if (status !== 'unchanged' && kind === 'text') {
                const baseText = base ? base.text : '';
                const targetText = target ? target.text : '';
                if (role === 'chapter') {
                    chapterDiff = compareChapterScenes(baseText, targetText, path);
                    wordDelta += chapterDiff.wordDelta;
                } else {
                    lineDiff = diffLines(baseText, targetText);
                }
            }

            files.push({
                path: path,
                role: role,
                kind: kind,
                status: status,
                baseSize: base ? StoreSchema.fileSize(base) : 0,
                targetSize: target ? StoreSchema.fileSize(target) : 0,
                chapterDiff: chapterDiff,
                lineDiff: lineDiff
            });
        }

        return deepFreeze({
            totalAffected: added + removed + modified,
            added: added,
            removed: removed,
            modified: modified,
            unchanged: unchanged,
            wordDelta: wordDelta,
            files: files
        });
    }

    function toBookFileRecord(versionFile, bookId, revision, updatedAt) {
        if (!versionFile) return null;
        const record = {
            bookId: bookId,
            path: versionFile.path,
            role: versionFile.role,
            kind: versionFile.kind,
            revision: revision,
            updatedAt: updatedAt
        };
        if (versionFile.kind === 'text') {
            record.text = versionFile.text;
        } else {
            record.blob = versionFile.blob;
            record.fingerprint = versionFile.fingerprint;
        }
        return record;
    }

    function planRestore(currentSnapshot, targetVersionSnapshot) {
        if (!currentSnapshot || !currentSnapshot.book || currentSnapshot.book.deletedAt !== undefined && currentSnapshot.book.deletedAt !== null) {
            return deepFreeze({ ok: false, code: 'restore-book-unavailable', message: 'The current book is not available for restore.' });
        }
        if (!targetVersionSnapshot || !targetVersionSnapshot.version ||
            targetVersionSnapshot.version.bookId !== currentSnapshot.book.id) {
            return deepFreeze({ ok: false, code: 'restore-version-mismatch', message: 'This version belongs to another book.' });
        }
        const currentByPath = new Map((currentSnapshot.files || []).map(function (f) { return [f.path, f]; }));
        const targetByPath = new Map((targetVersionSnapshot.files || []).map(function (f) { return [f.path, f]; }));
        const comparison = compareBooks(currentSnapshot.files, targetVersionSnapshot.files);
        const changes = [];

        for (const entry of comparison.files) {
            if (entry.status === 'unchanged') continue;
            const currentFile = currentByPath.get(entry.path) || null;
            const targetFile = targetByPath.get(entry.path) || null;
            changes.push({
                path: entry.path,
                before: currentFile ? Object.assign({}, currentFile) : null,
                after: toBookFileRecord(targetFile, currentSnapshot.book.id,
                    currentSnapshot.book.revision, currentSnapshot.book.updatedAt)
            });
        }

        if (!changes.length) {
            return deepFreeze({
                ok: false,
                code: 'restore-no-changes',
                message: 'The current book already matches this version.',
                comparison: comparison
            });
        }

        return deepFreeze({
            ok: true,
            bookId: currentSnapshot.book.id,
            baseRevision: currentSnapshot.book.revision,
            targetVersionId: targetVersionSnapshot.version.id,
            changes: changes,
            affectedFiles: comparison.files.filter(function (f) { return f.status !== 'unchanged'; }),
            comparison: comparison
        });
    }

    return deepFreeze({
        AUTO_EVERY: AUTO_EVERY,
        MAX_AUTO_VERSIONS: MAX_AUTO_VERSIONS,
        MAX_DIFF_LINES: MAX_DIFF_LINES,
        makeRecord: makeRecord,
        due: due,
        prune: prune,
        diffLines: diffLines,
        compareChapterScenes: compareChapterScenes,
        compareBooks: compareBooks,
        planRestore: planRestore
    });
});
