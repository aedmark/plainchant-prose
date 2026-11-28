const formatBtn = document.getElementById('formatBtn');
const markdownBoldBtn = document.getElementById('markdownBoldBtn');
const markdownItalicBtn = document.getElementById('markdownItalicBtn');

function canFormatMarkdown() {
    return /\.md$/i.test(activeFile) && !/^research\//i.test(activeFile);
}

function applyMarkdownEmphasis(kind) {
    if (!canFormatMarkdown()) return;
    const edit = Prose.planEmphasis(editor.value, editor.selectionStart, editor.selectionEnd, kind);
    if (!edit) {
        editor.focus({ preventScroll: true });
        showNotice('Select unformatted chapter text on a single line to add ' + kind + '.', true);
        return;
    }
    currentSnapshot = captureSnapshot();
    applyEdit(edit);
}

document.getElementById('editMenuBtn').addEventListener('click', () => {
    markdownBoldBtn.disabled = markdownItalicBtn.disabled = !canFormatMarkdown();
});
markdownBoldBtn.addEventListener('click', () => applyMarkdownEmphasis('bold'));
markdownItalicBtn.addEventListener('click', () => applyMarkdownEmphasis('italic'));
editor.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.isComposing || !canFormatMarkdown()) return;
    const key = e.key.toLowerCase();
    if (key !== 'b' && key !== 'i') return;
    e.preventDefault();
    if (!e.repeat) applyMarkdownEmphasis(key === 'b' ? 'bold' : 'italic');
});

function formatActiveFile() {
    syncBufferFromEditor();
    const before = editor.value;
    const res = Format.byPath(activeFile, before, { indent: Format.detectIndent(before) });
    if (!res) { showNotice('Format works on HTML, CSS, and JavaScript files.', true); return; }
    if (res.text === before) { showNotice(activeFile + ' is already formatted.'); return; }
    applyEdit(Editing.diffEdit(before, res.text, editor.selectionStart, editor.selectionEnd), {});
    showNotice('Formatted ' + activeFile + '. Press Ctrl/Cmd+Z to undo.');
}

formatBtn.addEventListener('click', formatActiveFile);
document.addEventListener('keydown', (e) => {
    if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyF' && !e.isComposing) {
        e.preventDefault();
        formatActiveFile();
    }
});
