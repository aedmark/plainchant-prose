/*
 * Pure prose narration-time estimates for Plainchant Prose (P4-04, D-049).
 * Estimates never enter source files and never touch browser, storage, desktop, or Node APIs.
 */
(function (root, factory) {
    const Stats = typeof module === 'object' && module.exports ? require('./stats.js') : root.Stats;
    const api = factory(Stats);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.Narration = api;
})(typeof self !== 'undefined' ? self : this, function (Stats) {
    'use strict';

    const DEFAULT_WPM = 150;
    const MIN_WPM = 80;
    const MAX_WPM = 400;

    function deepFreeze(value) {
        if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
        Object.freeze(value);
        Object.keys(value).forEach(function (key) { deepFreeze(value[key]); });
        return value;
    }

    const PRESETS = deepFreeze([
        { label: 'Slow aloud', wpm: 130 },
        { label: 'Standard narration', wpm: 150 },
        { label: 'Brisk aloud', wpm: 180 },
        { label: 'Silent reading', wpm: 250 }
    ]);

    function normalizeWpm(value) {
        if (Number.isSafeInteger(value) && value >= MIN_WPM && value <= MAX_WPM) {
            return deepFreeze({ ok: true, wpm: value });
        }
        return deepFreeze({
            ok: false,
            wpm: DEFAULT_WPM,
            code: 'wpm-invalid',
            message: 'Reading rate must be a whole number from ' + MIN_WPM + ' to ' + MAX_WPM + ' words per minute.'
        });
    }

    function effectiveWpm(value) {
        return normalizeWpm(value).wpm;
    }

    function estimateSeconds(words, wpm) {
        if (!Number.isSafeInteger(words) || words <= 0) return 0;
        return Math.round((words * 60) / effectiveWpm(wpm));
    }

    function formatDuration(seconds) {
        if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return '0s';
        const total = Math.round(seconds);
        if (total < 60) return total + 's';
        if (total < 3600) {
            const mins = Math.floor(total / 60);
            const remSecs = total % 60;
            return remSecs ? (mins + 'm ' + remSecs + 's') : (mins + 'm');
        }
        const hours = Math.floor(total / 3600);
        const remMins = Math.floor((total % 3600) / 60);
        return hours + 'h ' + remMins + 'm';
    }

    function estimateChapter(chapterOrSource, wpm, path, options) {
        const rate = effectiveWpm(wpm);
        const counted = chapterOrSource && Array.isArray(chapterOrSource.scenes) &&
            Number.isSafeInteger(chapterOrSource.words)
            ? chapterOrSource
            : Stats.countChapter(chapterOrSource, path, options);
        const seconds = estimateSeconds(counted.words, rate);
        const scenes = counted.scenes.map(function (scene) {
            const sSecs = estimateSeconds(scene.words, rate);
            return {
                index: scene.index,
                words: scene.words,
                seconds: sSecs,
                formatted: formatDuration(sSecs)
            };
        });
        return deepFreeze({
            path: counted.path || path || '',
            wpm: rate,
            words: counted.words,
            seconds: seconds,
            formatted: formatDuration(seconds),
            scenes: scenes
        });
    }

    function estimateBook(filesOrStats, wpm, options) {
        const rate = effectiveWpm(wpm);
        const counted = filesOrStats && Array.isArray(filesOrStats.chapters) &&
            Number.isSafeInteger(filesOrStats.words) && !filesOrStats.type
            ? filesOrStats
            : Stats.countBook(filesOrStats, options);
        const seconds = estimateSeconds(counted.words, rate);
        const chapters = counted.chapters.map(function (chapter) {
            const cSecs = estimateSeconds(chapter.words, rate);
            return {
                path: chapter.path,
                title: chapter.title,
                words: chapter.words,
                seconds: cSecs,
                formatted: formatDuration(cSecs),
                scenes: chapter.scenes.map(function (scene) {
                    const sSecs = estimateSeconds(scene.words, rate);
                    return {
                        index: scene.index,
                        words: scene.words,
                        seconds: sSecs,
                        formatted: formatDuration(sSecs)
                    };
                })
            };
        });
        return deepFreeze({
            wpm: rate,
            words: counted.words,
            seconds: seconds,
            formatted: formatDuration(seconds),
            chapters: chapters
        });
    }

    return deepFreeze({
        DEFAULT_WPM: DEFAULT_WPM,
        MIN_WPM: MIN_WPM,
        MAX_WPM: MAX_WPM,
        PRESETS: PRESETS,
        normalizeWpm: normalizeWpm,
        effectiveWpm: effectiveWpm,
        estimateSeconds: estimateSeconds,
        formatDuration: formatDuration,
        estimateChapter: estimateChapter,
        estimateBook: estimateBook
    });
});
