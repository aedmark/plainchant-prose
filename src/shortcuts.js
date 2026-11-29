(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.Shortcuts = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // `file` and `needle` point at the code that handles the key, so test/shortcuts.test.js can
    // fail when a shortcut listed here is removed or renamed.
    const GROUPS = [
        {
            title: 'Book chapter',
            items: [
                { keys: ['Ctrl/Cmd+S'], action: 'Save the open chapter locally', file: 'src/app/book-editor-ui.js', needle: "key === 's'" },
                { keys: ['Ctrl/Cmd+Z'], action: 'Undo the last chapter edit', file: 'src/app/book-editor-ui.js', needle: "undoBookChapter(" },
                { keys: ['Ctrl/Cmd+Shift+Z', 'Ctrl+Y'], action: 'Redo chapter edit', file: 'src/app/book-editor-ui.js', needle: "key === 'y'" },
                { keys: ['Ctrl/Cmd+B'], action: 'Add bold to selected chapter text', file: 'src/app/book-editor-ui.js', needle: "key === 'b'" },
                { keys: ['Ctrl/Cmd+I'], action: 'Add italic to selected chapter text', file: 'src/app/book-editor-ui.js', needle: "key === 'b' ? 'bold' : 'italic'" },
                { keys: ['Alt+Shift+N'], action: 'Insert an author note or wrap selected text', file: 'src/app/book-editor-ui.js', needle: "KeyN: 'note'" },
                { keys: ['Alt+Shift+B'], action: 'Mark selected cut text as a boneyard', file: 'src/app/book-editor-ui.js', needle: "KeyB: 'boneyard'" },
                { keys: ['Alt+Shift+S'], action: 'Insert a scene break on an empty line', file: 'src/app/book-editor-ui.js', needle: "KeyS: 'scene-break'" },
                { keys: ['Esc'], action: 'Exit focus mode while editing', file: 'src/app/book-editor-ui.js', needle: "setBookFocus(false)" }
            ]
        },
        {
            title: 'Books navigation',
            items: [
                { keys: ['Ctrl/Cmd+F'], action: 'Find across ordered chapters', file: 'src/app/book-editor-ui.js', needle: "setBookFindOpen(true, key === 'h')" },
                { keys: ['Ctrl/Cmd+H'], action: 'Find and replace across ordered chapters', file: 'src/app/book-editor-ui.js', needle: "key === 'f' || key === 'h'" },
                { keys: ['Alt+Up', 'Alt+Down'], action: 'Move the selected item in the Binder', file: 'src/app/book-binder-ui.js', needle: "event.key === 'ArrowUp'" },
                { keys: ['Alt+Left', 'Alt+Right'], action: 'Move the selected scene card in the Corkboard', file: 'src/app/book-corkboard-ui.js', needle: "ArrowLeft: 'up'" }
            ]
        },
        {
            title: 'Anywhere',
            items: [
                { keys: ['F1', 'Ctrl/Cmd+/'], action: 'Open this guide', file: 'src/app/help.js', needle: "e.key === 'F1'" },
                { keys: ['Esc'], action: 'Close the open dialog', file: 'src/app/dialogs.js', needle: "e.key === 'Escape'" }
            ]
        }
    ];

    function all() {
        const out = [];
        GROUPS.forEach((g) => g.items.forEach((item) => out.push(Object.assign({ group: g.title }, item))));
        return out;
    }

    return { GROUPS: GROUPS, all: all };
});
