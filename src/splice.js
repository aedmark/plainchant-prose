/*
 * Strict source-range splice application for Plainchant Prose (P1-03, D-002).
 * Ranges are zero-based, half-open UTF-16 code-unit offsets. Ambiguous edits are refused before source changes.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.Splice = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    function fail(ErrorType, code, message) {
        const problem = new ErrorType(message);
        problem.code = code;
        throw problem;
    }

    function validate(source, edits) {
        if (typeof source !== 'string') fail(TypeError, 'source-not-string', 'Splice source must be a string.');
        if (!Array.isArray(edits)) fail(TypeError, 'edits-not-array', 'Splice edits must be an array.');
        const ordered = edits.map(function (edit, index) {
            if (!edit || typeof edit !== 'object') {
                fail(TypeError, 'edit-not-object', 'Splice edit ' + index + ' must be an object.');
            }
            if (!Number.isSafeInteger(edit.start) || !Number.isSafeInteger(edit.end)) {
                fail(TypeError, 'edit-range-not-integer', 'Splice edit ' + index + ' needs integer offsets.');
            }
            if (edit.start < 0 || edit.end < edit.start || edit.end > source.length) {
                fail(RangeError, 'edit-range-outside-source', 'Splice edit [' + edit.start + ', ' + edit.end +
                    ') is outside the source.');
            }
            if (typeof edit.text !== 'string') {
                fail(TypeError, 'edit-text-not-string', 'Splice edit ' + index + ' replacement must be a string.');
            }
            return { start: edit.start, end: edit.end, text: edit.text, index: index };
        }).sort(function (left, right) {
            return left.start - right.start || left.end - right.end || left.index - right.index;
        });

        let occupiedEnd = -1;
        let priorStart = -1;
        for (const current of ordered) {
            if (current.start === priorStart || current.start < occupiedEnd) {
                fail(RangeError, 'edit-ranges-overlap', 'Splice edits overlap or share an ambiguous start at offset ' +
                    current.start + '.');
            }
            priorStart = current.start;
            occupiedEnd = Math.max(occupiedEnd, current.end);
        }
        return ordered;
    }

    function apply(source, edits) {
        const ordered = validate(source, edits);
        let output = source;
        for (let index = ordered.length - 1; index >= 0; index--) {
            const edit = ordered[index];
            output = output.slice(0, edit.start) + edit.text + output.slice(edit.end);
        }
        return output;
    }

    // A textarea exposes CRLF as one LF. Its UTF-16 offsets still include the BOM and count lone CR as one unit.
    function fromTextarea(source, start, end) {
        if (typeof source !== 'string') fail(TypeError, 'source-not-string', 'Splice source must be a string.');
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) {
            fail(TypeError, 'edit-range-not-integer', 'A textarea range needs integer offsets.');
        }
        if (start < 0 || end < start || end > source.length) {
            fail(RangeError, 'edit-range-outside-source', 'The textarea range is outside the source.');
        }
        for (let cr = source.indexOf('\r\n'); cr !== -1 && cr < end; cr = source.indexOf('\r\n', cr + 2)) {
            if (cr < start) start++;
            end++;
        }
        if (end > source.length) {
            fail(RangeError, 'edit-range-outside-source', 'The textarea range is outside the source.');
        }
        return { start: start, end: end };
    }

    function textareaChange(before, after, selection, caret, inputType) {
        if (before === after) return null;
        const delta = after.length - before.length;
        function replacement(start, end) {
            const insertedEnd = end + delta;
            if (start < 0 || end > before.length || insertedEnd < start) return null;
            if (before.slice(0, start) !== after.slice(0, start) || before.slice(end) !== after.slice(insertedEnd)) {
                return null;
            }
            return { start: start, end: end, text: after.slice(start, insertedEnd) };
        }
        if (selection) {
            let change = replacement(selection.start, selection.end);
            if (change) return change;
            if (delta < 0 && selection.start === selection.end && inputType.startsWith('delete')) {
                const start = inputType.endsWith('Backward') ? selection.start + delta : selection.start;
                change = replacement(start, start - delta);
                if (change) return change;
            }
        }

        // Spellcheck, composition, and some native commands replace text outside the old selection.
        // Prefer the new caret as the right edge when the source after it agrees.
        let end = caret - delta;
        let afterEnd = caret;
        if (end < 0 || end > before.length || before.slice(end) !== after.slice(afterEnd)) {
            end = before.length;
            afterEnd = after.length;
            while (end > 0 && afterEnd > 0 && before.charAt(end - 1) === after.charAt(afterEnd - 1)) {
                end--;
                afterEnd--;
            }
        }
        let start = 0;
        while (start < end && start < afterEnd && before.charAt(start) === after.charAt(start)) start++;
        return { start: start, end: end, text: after.slice(start, afterEnd) };
    }

    return { apply: apply, validate: validate, fromTextarea: fromTextarea, textareaChange: textareaChange };
});
