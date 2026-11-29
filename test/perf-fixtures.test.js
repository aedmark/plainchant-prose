const { generatePerfBook, countPrintableWords } = require('./perf-fixtures.js');

test('perf-fixtures: 60k, 120k, and 200k books are deterministic with exact printable word counts', () => {
    const f60a = generatePerfBook(60000);
    const f60b = generatePerfBook(60000);
    assert.deepEqual(f60a, f60b);
    assert.equal(countPrintableWords(f60a), 60000);

    const parsed60 = Prose.parseBook(f60a);
    assert.equal(parsed60.exportBlocking, false);
    assert.ok(parsed60.parts.length >= 3);
    assert.ok(parsed60.chapters.length >= 28);

    const binder60 = BookChange.binder(f60a);
    assert.ok(binder60.items.some((i) => i.type === 'chapter' && i.scenes.some((s) => s.synopsis)));
    assert.ok(binder60.items.some((i) => i.type === 'chapter' && i.scenes.some((s) => !s.synopsis)));

    const found60 = BookChange.findInBook(f60a, 'harbour', { caseSensitive: false });
    assert.ok(found60.total > 100);

    const movePlan = BookChange.planSceneStep(f60a, '01-chapter.md', 0, 'down');
    assert.equal(movePlan.ok, true);
    const moved = BookChange.apply(f60a, movePlan);
    assert.deepEqual(BookChange.apply(moved, BookChange.invert(movePlan)), f60a);

    assert.equal(countPrintableWords(generatePerfBook(120000)), 120000);
    assert.equal(countPrintableWords(generatePerfBook(200000)), 200000);
});
