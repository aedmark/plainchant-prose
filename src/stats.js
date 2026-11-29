/*
 * Pure printable word-count rules for Plainchant Prose (P4-01, D-011).
 * Never mutates inputs or touches browser, storage, desktop, or Node APIs.
 */
(function (root, factory) {
    const Prose = typeof module === 'object' && module.exports ? require('./prose.js') : root.Prose;
    const api = factory(Prose);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.Stats = api;
})(typeof self !== 'undefined' ? self : this, function (Prose) {
    'use strict';

    const WORD_PATTERN = "[\\p{L}\\p{N}]+(?:['\\u2019-][\\p{L}\\p{N}]+)*";
    const WORD_RE = new RegExp(WORD_PATTERN, 'gu');
    const MAX_TARGET_WORDS = 10000000;
    const MAX_CHAPTER_TARGETS = 2000;
    const MAX_DAILY_DAYS = 730;
    const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

    function deepFreeze(value) {
        if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
        Object.freeze(value);
        Object.keys(value).forEach(function (key) { deepFreeze(value[key]); });
        return value;
    }

    function countWords(text) {
        if (typeof text !== 'string' || !text) return 0;
        const matches = text.match(WORD_RE);
        return matches ? matches.length : 0;
    }

    function collectInlineText(nodes, selStart, selEnd, out) {
        if (!Array.isArray(nodes)) return;
        for (const node of nodes) {
            if (node.type === 'text' && typeof node.text === 'string') {
                if (!node.range || (selStart === null && selEnd === null)) {
                    out.push(node.text);
                } else {
                    const s = Math.max(selStart, node.range.start);
                    const e = Math.min(selEnd, node.range.end);
                    if (e > s) {
                        if (s === node.range.start && e === node.range.end) {
                            out.push(node.text);
                        } else {
                            out.push(node.text.slice(s - node.range.start, e - node.range.start));
                        }
                    }
                }
            } else if (Array.isArray(node.children)) {
                collectInlineText(node.children, selStart, selEnd, out);
            }
        }
    }

    function blockWords(block, selStart, selEnd) {
        if (!block) return 0;
        if (block.type === 'title' || block.type === 'heading') {
            const parts = [];
            collectInlineText(block.inlines, selStart, selEnd, parts);
            return countWords(parts.join(''));
        }
        if ((block.type === 'paragraph' || block.type === 'quote') && Array.isArray(block.lines)) {
            let total = 0;
            for (const line of block.lines) {
                const parts = [];
                collectInlineText(line.inlines, selStart, selEnd, parts);
                total += countWords(parts.join(''));
            }
            return total;
        }
        return 0;
    }

    function validFootnoteWords(chapter) {
        if (!chapter || !chapter.footnotes) return 0;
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
        let total = 0;
        refCounts.forEach(function (count, label) {
            if (count === 1 && defCounts.get(label) === 1) {
                const def = defByLabel.get(label);
                def.inlines.forEach(function (seg) {
                    const parts = [];
                    collectInlineText(seg, null, null, parts);
                    total += countWords(parts.join(''));
                });
            }
        });
        return total;
    }

    function countChapter(chapterOrSource, path, options) {
        const chapter = typeof chapterOrSource === 'string'
            ? Prose.parseChapter(chapterOrSource, path || 'chapter.md', options)
            : chapterOrSource;
        if (!chapter || chapter.type !== 'chapter') {
            return deepFreeze({ path: path || '', words: 0, titleWords: 0, footnoteWords: 0, scenes: [] });
        }
        const titleWords = chapter.title ? blockWords(chapter.title, null, null) : 0;
        const scenes = chapter.scenes.map(function (scene, index) {
            let words = 0;
            for (const block of scene.blocks) words += blockWords(block, null, null);
            return { index: index, words: words, range: scene.range };
        });
        const sceneSum = scenes.reduce(function (sum, scene) { return sum + scene.words; }, 0);
        return deepFreeze({
            path: chapter.path,
            words: titleWords + sceneSum,
            titleWords: titleWords,
            footnoteWords: validFootnoteWords(chapter),
            scenes: scenes
        });
    }

    function countSelection(source, start, end, chapterOrOptions) {
        if (typeof source !== 'string' || !Number.isInteger(start) || !Number.isInteger(end)) return 0;
        const lo = Math.max(0, Math.min(start, end));
        const hi = Math.min(source.length, Math.max(start, end));
        if (hi <= lo) return 0;
        const chapter = chapterOrOptions && chapterOrOptions.type === 'chapter'
            ? chapterOrOptions
            : Prose.parseChapter(source, 'selection.md', chapterOrOptions);
        let total = 0;
        for (const block of chapter.blocks) {
            if (block.range.end <= lo || block.range.start >= hi) continue;
            total += blockWords(block, lo, hi);
        }
        return total;
    }

    function countBook(files, options) {
        const book = files && files.type === 'book' ? files : Prose.parseBook(files, options);
        let words = 0;
        let footnoteWords = 0;
        let sceneCount = 0;
        const chapters = book.chapters.map(function (chapter) {
            const counted = countChapter(chapter);
            words += counted.words;
            footnoteWords += counted.footnoteWords;
            sceneCount += counted.scenes.length;
            return {
                path: counted.path,
                title: chapter.title ? chapter.title.text : counted.path,
                words: counted.words,
                titleWords: counted.titleWords,
                footnoteWords: counted.footnoteWords,
                scenes: counted.scenes
            };
        });
        return deepFreeze({
            words: words,
            footnoteWords: footnoteWords,
            chapterCount: chapters.length,
            sceneCount: sceneCount,
            chapters: chapters
        });
    }

    function plainObject(value) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
        const prototype = Object.getPrototypeOf(value);
        return prototype === Object.prototype || prototype === null;
    }

    function validTargetCount(value) {
        return Number.isSafeInteger(value) && value >= 1 && value <= MAX_TARGET_WORDS;
    }

    function pad2(n) {
        return n < 10 ? '0' + n : String(n);
    }

    function pad4(n) {
        if (n < 10) return '000' + n;
        if (n < 100) return '00' + n;
        if (n < 1000) return '0' + n;
        return String(n);
    }

    function localDateKey(timestamp) {
        let d;
        if (timestamp instanceof Date) d = timestamp;
        else if (typeof timestamp === 'number' && Number.isFinite(timestamp)) d = new Date(timestamp);
        else return null;
        const time = d.getTime();
        if (!Number.isFinite(time)) return null;
        const year = d.getFullYear();
        if (year < 0 || year > 9999) return null;
        return pad4(year) + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    }

    function isValidDateKey(key) {
        if (typeof key !== 'string') return false;
        const match = DATE_KEY_RE.exec(key);
        if (!match) return false;
        const y = Number(match[1]);
        const m = Number(match[2]);
        const day = Number(match[3]);
        const dt = new Date(Date.UTC(y, m - 1, day));
        return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === day;
    }

    function prevDateKey(dateKey) {
        if (!isValidDateKey(dateKey)) return null;
        const match = DATE_KEY_RE.exec(dateKey);
        const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) - 1));
        return pad4(dt.getUTCFullYear()) + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate());
    }

    function trimDaily(daily) {
        const keys = Object.keys(daily).sort();
        const start = keys.length > MAX_DAILY_DAYS ? keys.length - MAX_DAILY_DAYS : 0;
        const trimmed = {};
        for (let i = start; i < keys.length; i++) trimmed[keys[i]] = daily[keys[i]];
        return trimmed;
    }

    function normalizeTargetRecord(bookId, record) {
        const id = typeof bookId === 'string' ? bookId : '';
        const src = plainObject(record) ? record : {};
        let bookTarget = null;
        if (validTargetCount(src.bookTarget)) {
            bookTarget = src.bookTarget;
        } else if (src.bookTarget === undefined && validTargetCount(src.words)) {
            bookTarget = src.words;
        }

        const chapterTargets = {};
        if (plainObject(src.chapterTargets)) {
            const keys = Object.keys(src.chapterTargets);
            let count = 0;
            for (const key of keys) {
                if (count >= MAX_CHAPTER_TARGETS) break;
                if (typeof key === 'string' && key.length > 0 && key.length <= 1024 &&
                    validTargetCount(src.chapterTargets[key])) {
                    chapterTargets[key] = src.chapterTargets[key];
                    count++;
                }
            }
        }

        const rawDaily = {};
        if (plainObject(src.daily)) {
            for (const key of Object.keys(src.daily)) {
                if (!isValidDateKey(key)) continue;
                const entry = src.daily[key];
                if (!plainObject(entry)) continue;
                if (Number.isSafeInteger(entry.startWords) && entry.startWords >= 0 &&
                    Number.isSafeInteger(entry.endWords) && entry.endWords >= 0) {
                    rawDaily[key] = {
                        startWords: entry.startWords,
                        endWords: entry.endWords,
                        netWords: entry.endWords - entry.startWords
                    };
                }
            }
        }
        const daily = trimDaily(rawDaily);
        const updatedAt = Number.isSafeInteger(src.updatedAt) && src.updatedAt >= 0 ? src.updatedAt : 0;

        return deepFreeze({
            bookId: id,
            bookTarget: bookTarget,
            chapterTargets: chapterTargets,
            daily: daily,
            updatedAt: updatedAt
        });
    }

    function cloneMutableTarget(norm) {
        const chapterTargets = {};
        for (const k of Object.keys(norm.chapterTargets)) chapterTargets[k] = norm.chapterTargets[k];
        const daily = {};
        for (const k of Object.keys(norm.daily)) {
            daily[k] = {
                startWords: norm.daily[k].startWords,
                endWords: norm.daily[k].endWords,
                netWords: norm.daily[k].netWords
            };
        }
        return {
            bookId: norm.bookId,
            bookTarget: norm.bookTarget,
            chapterTargets: chapterTargets,
            daily: daily,
            updatedAt: norm.updatedAt
        };
    }

    function updateTargets(record, patch, now) {
        const norm = normalizeTargetRecord(record && record.bookId, record);
        if (!plainObject(patch)) {
            return deepFreeze({ ok: false, code: 'target-invalid', message: 'Target update must be an object.' });
        }
        const next = cloneMutableTarget(norm);

        if (Object.prototype.hasOwnProperty.call(patch, 'bookTarget')) {
            const val = patch.bookTarget;
            if (val === null || val === '' || val === undefined) {
                next.bookTarget = null;
            } else if (validTargetCount(val)) {
                next.bookTarget = val;
            } else {
                return deepFreeze({
                    ok: false,
                    code: 'target-invalid',
                    message: 'Book target must be a whole number from 1 to 10,000,000.'
                });
            }
        }

        if (Object.prototype.hasOwnProperty.call(patch, 'chapterTarget')) {
            const ch = patch.chapterTarget;
            if (!plainObject(ch) || typeof ch.path !== 'string' || !ch.path || ch.path.length > 1024) {
                return deepFreeze({
                    ok: false,
                    code: 'target-invalid',
                    message: 'Chapter target requires a valid chapter path.'
                });
            }
            const val = ch.target;
            if (val === null || val === '' || val === undefined) {
                delete next.chapterTargets[ch.path];
            } else if (validTargetCount(val) &&
                (Object.prototype.hasOwnProperty.call(next.chapterTargets, ch.path) ||
                 Object.keys(next.chapterTargets).length < MAX_CHAPTER_TARGETS)) {
                next.chapterTargets[ch.path] = val;
            } else {
                return deepFreeze({
                    ok: false,
                    code: 'target-invalid',
                    message: 'Chapter target must be a whole number from 1 to 10,000,000.'
                });
            }
        }

        if (Number.isSafeInteger(now) && now >= 0) next.updatedAt = now;
        return deepFreeze({ ok: true, record: next });
    }

    function recordDailyProgress(record, currentBookWords, dateKey, now, baselineWords) {
        const norm = normalizeTargetRecord(record && record.bookId, record);
        if (!Number.isSafeInteger(currentBookWords) || currentBookWords < 0 || !isValidDateKey(dateKey)) {
            return norm;
        }
        const next = cloneMutableTarget(norm);
        const existing = next.daily[dateKey];
        if (existing) {
            next.daily[dateKey] = {
                startWords: existing.startWords,
                endWords: currentBookWords,
                netWords: currentBookWords - existing.startWords
            };
        } else {
            const start = (Number.isSafeInteger(baselineWords) && baselineWords >= 0)
                ? baselineWords : currentBookWords;
            next.daily[dateKey] = {
                startWords: start,
                endWords: currentBookWords,
                netWords: currentBookWords - start
            };
        }
        next.daily = trimDaily(next.daily);
        if (Number.isSafeInteger(now) && now >= 0) next.updatedAt = now;
        return deepFreeze(next);
    }

    function computeStreak(daily, todayKey) {
        if (!isValidDateKey(todayKey) || !daily || typeof daily !== 'object') return 0;
        function positiveDay(key) {
            if (!key || !Object.prototype.hasOwnProperty.call(daily, key)) return false;
            const entry = daily[key];
            return Boolean(entry && Number.isSafeInteger(entry.startWords) &&
                Number.isSafeInteger(entry.endWords) && (entry.endWords - entry.startWords) > 0);
        }
        let cursor = null;
        if (positiveDay(todayKey)) {
            cursor = todayKey;
        } else {
            const yesterday = prevDateKey(todayKey);
            if (positiveDay(yesterday)) cursor = yesterday;
        }
        if (!cursor) return 0;
        let streak = 0;
        while (cursor && streak < MAX_DAILY_DAYS && positiveDay(cursor)) {
            streak++;
            cursor = prevDateKey(cursor);
        }
        return streak;
    }

    function summarizeTargets(record, bookStats, activeChapterPath, todayKey) {
        const norm = normalizeTargetRecord(record && record.bookId, record);
        const bookWords = bookStats && Number.isSafeInteger(bookStats.words) ? bookStats.words : 0;
        const bookTarget = norm.bookTarget;
        const bookPercent = bookTarget ? Math.min(100, Math.round((bookWords / bookTarget) * 100)) : null;

        const chapters = bookStats && Array.isArray(bookStats.chapters) ? bookStats.chapters : [];
        const active = activeChapterPath ? chapters.find(function (c) { return c.path === activeChapterPath; }) : null;
        const chapterWords = active && Number.isSafeInteger(active.words) ? active.words : null;
        const chapterTarget = (activeChapterPath && norm.chapterTargets[activeChapterPath]) || null;
        const chapterPercent = (chapterTarget && chapterWords !== null)
            ? Math.min(100, Math.round((chapterWords / chapterTarget) * 100))
            : null;

        const today = (isValidDateKey(todayKey) && norm.daily[todayKey])
            ? norm.daily[todayKey]
            : { startWords: bookWords, endWords: bookWords, netWords: 0 };

        const history = Object.keys(norm.daily).sort().reverse().map(function (date) {
            const entry = norm.daily[date];
            return {
                date: date,
                startWords: entry.startWords,
                endWords: entry.endWords,
                netWords: entry.netWords
            };
        });

        return deepFreeze({
            bookWords: bookWords,
            bookTarget: bookTarget,
            bookPercent: bookPercent,
            chapterPath: activeChapterPath || null,
            chapterWords: chapterWords,
            chapterTarget: chapterTarget,
            chapterPercent: chapterPercent,
            today: today,
            streak: computeStreak(norm.daily, todayKey),
            history: history
        });
    }

    return deepFreeze({
        WORD_PATTERN: WORD_PATTERN,
        MAX_TARGET_WORDS: MAX_TARGET_WORDS,
        MAX_CHAPTER_TARGETS: MAX_CHAPTER_TARGETS,
        MAX_DAILY_DAYS: MAX_DAILY_DAYS,
        countWords: countWords,
        countChapter: countChapter,
        countSelection: countSelection,
        countBook: countBook,
        localDateKey: localDateKey,
        normalizeTargetRecord: normalizeTargetRecord,
        updateTargets: updateTargets,
        recordDailyProgress: recordDailyProgress,
        computeStreak: computeStreak,
        summarizeTargets: summarizeTargets
    });
});
