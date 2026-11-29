function novelFixture() {
    return {
        'book.txt': [
            'Title: The Salt Road',
            'Author: A. Writer',
            'Language: en',
            '',
            'Part: Part One',
            '01-harbour.md',
            '02-crossing.md',
            'Part: Part Two',
            '03-beacon.md',
            ''
        ].join('\n'),
        '01-harbour.md': [
            '# The Harbour',
            '= Mara waits at the low-tide pier.',
            '',
            'The tide left a **silver** line along the *stone* wall.[^n1]',
            '',
            '* * *',
            '= The letter arrives.',
            '',
            '> Wait here until the lantern turns.',
            '',
            '[[Private note: expand dockyard sound.]]',
            '/* Boneyard: old opening paragraph. */',
            '',
            '[^n1]: Low water was recorded at dawn.'
        ].join('\n'),
        '02-crossing.md': [
            '# The Crossing',
            '',
            'Fog settled across the channel before noon.',
            ''
        ].join('\n'),
        '03-beacon.md': [
            '# The Beacon',
            '',
            'A light answered from the far headland.[^n2]',
            '',
            '[^n2]: Built in 1894.'
        ].join('\n')
    };
}

function nonfictionFixture() {
    return {
        'book.txt': [
            'Title: Tidal Signals',
            'Author: B. Researcher',
            'Language: en-GB',
            'Publish Date: 2026-11',
            'Publisher: North Star Press',
            'Series: Maritime Monographs',
            '',
            '01-methods.md',
            '02-findings.md',
            ''
        ].join('\n'),
        '01-methods.md': [
            '# Survey Methods',
            '',
            '## Tide Gauges',
            '',
            'Three stations logged hourly heights.[^m1]',
            '',
            '### Calibration',
            '',
            'Zero marks used **brass** plates.',
            '',
            '[^m1]: See *Admiralty Tide Tables*.'
        ].join('\n'),
        '02-findings.md': [
            '# Findings',
            '',
            '> Observed lag averaged twelve minutes.',
            '',
            '## Summary',
            '',
            'Harbour geometry governs the delay.',
            ''
        ].join('\n')
    };
}

module.exports = {
    novelFixture: novelFixture,
    nonfictionFixture: nonfictionFixture
};
