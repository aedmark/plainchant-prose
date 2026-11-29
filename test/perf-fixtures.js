const Prose = require('../src/prose.js');

const VOCAB = [
    'harbour', 'lantern', 'salt', 'tide', 'pier', 'ferry', 'stone', 'bell',
    'shadow', 'water', 'timber', 'wind', 'channel', 'anchor', 'compass', 'marsh',
    'cliff', 'signal', 'watch', 'curlew', 'granite', 'drift', 'wake', 'beacon',
    'caf\u00e9', 'na\u00efve', 'r\u00e9sum\u00e9', 'fjord'
];

function collectInlines(inlines, out) {
    if (!Array.isArray(inlines)) return;
    for (const node of inlines) {
        if (node.type === 'text' && typeof node.text === 'string') out.push(node.text);
        else if (Array.isArray(node.children)) collectInlines(node.children, out);
    }
}

function countChapterWords(chapter) {
    let total = 0;
    const countText = (text) => {
        const matches = text.trim().match(/\S+/g);
        if (matches) total += matches.length;
    };
    if (chapter.title) {
        const parts = [];
        collectInlines(chapter.title.inlines, parts);
        countText(parts.join(''));
    }
    for (const block of chapter.blocks) {
        if (block.type === 'heading') {
            const parts = [];
            collectInlines(block.inlines, parts);
            countText(parts.join(''));
        } else if ((block.type === 'paragraph' || block.type === 'quote') && Array.isArray(block.lines)) {
            for (const line of block.lines) {
                const parts = [];
                collectInlines(line.inlines, parts);
                countText(parts.join(''));
            }
        }
    }
    return total;
}

function countPrintableWords(files) {
    const book = Prose.parseBook(files);
    let total = 0;
    for (const chapter of book.chapters) total += countChapterWords(chapter);
    return total;
}

function makeSentence(seed, wordCount) {
    const words = [];
    for (let i = 0; i < wordCount; i++) {
        let w = VOCAB[(seed * 7 + i * 13) % VOCAB.length];
        if (i === 0) w = w.charAt(0).toUpperCase() + w.slice(1);
        else if (i === 3 && seed % 5 === 0) w = '*' + w + '*';
        else if (i === 6 && seed % 7 === 0) w = '**' + w + '**';
        words.push(w);
    }
    return words.join(' ') + '.';
}

function buildChapter(index, scenesCount, wordsPerScene, includeExtras) {
    const lines = ['# Chapter ' + (index + 1)];
    for (let s = 0; s < scenesCount; s++) {
        if (s > 0) lines.push('', '* * *');
        if (s % 2 === 0) lines.push('= Scene ' + (s + 1) + ' synopsis for chapter ' + (index + 1) + '.');
        lines.push('');
        if (s === 0 && includeExtras) {
            lines.push('## Section ' + (index + 1) + ' \u{1F30A}', '');
        }
        let remaining = wordsPerScene;
        let paraIdx = 0;
        while (remaining > 0) {
            const take = Math.min(remaining, 14);
            const sent = makeSentence(index * 31 + s * 17 + paraIdx, take);
            if (paraIdx === 1 && s === 0 && includeExtras) {
                lines.push('> ' + sent, '');
            } else if (paraIdx === 2 && s === 0 && includeExtras) {
                lines.push(sent + '[^fn' + index + '] [[Author note: verify tide table.]]', '');
            } else if (paraIdx === 3 && s === 0 && includeExtras) {
                lines.push(sent + ' /* Boneyard: earlier harbour draft. */', '');
            } else {
                lines.push(sent, '');
            }
            remaining -= take;
            paraIdx++;
        }
    }
    if (includeExtras) {
        lines.push('[^fn' + index + ']: Reference note for chapter ' + (index + 1) + '.', '');
    }
    return lines.join('\n');
}

function generatePerfBook(targetWords) {
    if (!Number.isInteger(targetWords) || targetWords < 1000) {
        throw new Error('Target words must be an integer >= 1000');
    }
    const longChapters = 4;
    const shortChapters = targetWords >= 200000 ? 36 : (targetWords >= 120000 ? 30 : 24);
    const totalChapters = longChapters + shortChapters;
    const longShare = Math.floor(targetWords * 0.36);
    const shortShare = Math.floor(targetWords * 0.56);
    const longTarget = Math.floor(longShare / longChapters);
    const shortTarget = Math.floor(shortShare / (shortChapters - 1));

    const files = {};
    const indexLines = [
        'Title: Performance Fixture (' + targetWords + ' words)',
        'Author: Plainchant Prose Benchmark',
        'Language: en',
        ''
    ];
    let usedWords = 0;
    for (let i = 0; i < totalChapters; i++) {
        if (i % 10 === 0) indexLines.push('Part: Part ' + (Math.floor(i / 10) + 1));
        const name = String(i + 1).padStart(2, '0') + '-chapter.md';
        indexLines.push(name);
        if (i < totalChapters - 1) {
            const isLong = i < longChapters;
            const scenesCount = isLong ? 12 : 3;
            const target = isLong ? longTarget : shortTarget;
            const text = buildChapter(i, scenesCount, Math.max(20, Math.floor(target / scenesCount)), i % 2 === 0);
            files[name] = text;
            usedWords += countChapterWords(Prose.parseChapter(text, name));
        }
    }
    const lastIdx = totalChapters - 1;
    const lastName = String(lastIdx + 1).padStart(2, '0') + '-chapter.md';
    const remaining = Math.max(2, targetWords - usedWords);
    const titleWords = 2; // "# Chapter N"
    const bodyWordsNeeded = Math.max(0, remaining - titleWords);
    const tailLines = ['# Chapter ' + (lastIdx + 1), ''];
    let left = bodyWordsNeeded;
    let seed = 900;
    while (left > 0) {
        const chunk = Math.min(left, 15);
        const words = [];
        for (let k = 0; k < chunk; k++) words.push(VOCAB[(seed + k) % VOCAB.length]);
        tailLines.push(words.join(' '), '');
        left -= chunk;
        seed += 17;
    }
    files[lastName] = tailLines.join('\n');
    files['book.txt'] = indexLines.join('\n') + '\n';
    return files;
}

module.exports = {
    generatePerfBook: generatePerfBook,
    countPrintableWords: countPrintableWords
};
