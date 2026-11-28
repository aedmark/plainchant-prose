# Testing

This document defines the evidence required as Plainchant Prose is implemented. The repository currently carries
trimmed Scribe-derived Node and Rust suites, the normative `P1-01` source fixtures, the pure `P1-02` parser and
`P1-03` range-splice suites, the `P1-04` IndexedDB rules, the `P1-05` recovery suite, the `P1-06` folder-conflict
and explicit-transfer suites, and the `P1-07` native selected-root suite.

## Suites

| Suite | Planned file or command | Proves | Does not prove | Needs |
| --- | --- | --- | --- | --- |
| Documentation, current | `python3 tools/check_docs.py` | Active documents agree on IDs, links, paths, placeholders, and handoff shape | Product design is correct or code exists | Python 3 |
| Node foundation and Prose domain, current | `npm test` through `test/run.js` | Retained pure modules, structure, packaging, configured oracles, source fixtures, parsing, escaping, lossless index splices, IndexedDB record rules, recovery decisions, three-way sync rules, and bounded book packages remain green | DOM, real IndexedDB, native files, or writing UI | Node and optional external tools |
| Native Rust shell, current | `cargo test --manifest-path src-tauri/Cargo.toml` | Selected-root ownership, managed-path confinement, fingerprints, limits, rollback, recovery warning, permission loss, and watch coalescing pass on temporary Linux folders | A clicked native dialog, real Tauri event delivery, disk-full behavior, or a packaged window | Rust and Cargo on Linux |
| Later Prose unit and structure, planned | Expanded `npm test` | Book-change, sync, structure, and export contracts | DOM, real IndexedDB, native files, or writing UI | Later Phase 1 implementation |
| Browser foundation and persistence, current | `npm run test:browser` | Under the exact CSP, Books opens one Markdown starter, saves before legacy navigation, and preserves editing and autosave in focus mode. Colour hints align in a short desktop chapter and a scrolling narrow chapter, restore visible text on induced drift, and support retry. The suite also covers ZIP import, single-writer ownership, undo and redo, recovery, folder preflights, pending intents, deletion, and quota | Packaged Tauri lock availability or text layout, IME and assistive technology, real native files, service-worker upgrades, and a full manual layout matrix | Installed Chrome or Chromium |
| Browser workflows, planned | Expanded `npm run test:browser` | Editor, undo, IndexedDB, recovery, accessibility mechanics, service worker, and main workflows in one headless engine | Other browsers, real assistive technology, or a human-visible layout | Phase 1 implementation |
| Desktop shell, current | `npm run tauri:test` | The native Rust shell suite runs through the maintained package command | Native dialogs, real watcher delivery through a packaged webview, and a human-visible window | Rust and Cargo on Linux |
| EPUB oracle, current when configured | Part of `npm test` | Retained handoff fixtures satisfy the observed EPUBCheck version | Future Prose output, Scribe interpretation, or reading-system rendering | Java and EPUBCheck |
| Accessibility oracle, current when configured | Part of `npm test` | Ace can produce a report for the retained EPUB export | Future Prose accessibility or reading-system behaviour | Ace and Chrome or Chromium |
| Scribe compatibility, planned | Dedicated fixture runner from `P3-05` | The recorded Scribe commit imports and re-exports expected structure | Future Scribe versions or visual quality | Sibling repository at recorded commit |
| DOCX oracle, current when configured | Part of `npm test` | LibreOffice conversion output imports with the expected retained structure | Microsoft Word compatibility | LibreOffice |
| Manual release matrix, planned | Procedure in this document | Named workflows worked on named real environments | Untested platforms or repeatability | Maintainer access |

The fast set is `npm test` plus `python3 tools/check_docs.py`. The full foundation set adds
`npm run test:browser`, `npm run tauri:test`, and configured optional oracles. Native-page CSP changes always require
the maintained browser run under the exact configured policy.

## Evidence rules

- HANDOFF owns dated results. This file owns commands and proof boundaries.
- A test result names the commit, operating system, runtime or browser version, and external-oracle version when they
  can affect the claim.
- A suite that cannot find an optional oracle prints "not run" and its reason. It never prints "passed" for a skip
  (D-006).
- A new check is trusted only after a deliberate mutation of the implementation makes it fail for the intended reason.
- Timing evidence records several runs, the fixture size, machine, and distribution; one busy-machine miss is not a
  performance conclusion.
- Cross-Zone tests do not modify a sibling repository. They use its existing command or a detached artifact and record
  the exact commit.

## Before any run

- Read HANDOFF for the current schema, cache, fixture, and oracle state.
- Use fresh temporary folders and disposable browser profiles. Never point an automated test at a writer's book folder,
  normal browser profile, or production IndexedDB origin.
- Cap archive entry count, individual file size, total inflated size, and parser input before hostile fixtures run.
- Preserve manually downloaded oracles and corpora. A reset script must name exactly what it deletes.
- For folder-sync tests, create a dedicated temporary root and assert its canonical path before any deletion.
- Treat the retained commands as foundation evidence until the relevant Phase 1 item adds a Prose domain contract.

## Current checks

```bash
python3 tools/check_docs.py
npm test
npm run test:browser
npm run tauri:test
```

A documentation pass ends with zero errors. Warnings require review and may indicate that HANDOFF needs
consolidation. The retained code suites must end with their own passing summaries. Optional oracles report `not run`
and a reason. The source-fixture checks validate the written contract and exact ranges; the separate parser tests
exercise the implementation against them.

## Source grammar fixtures

`test/fixtures/prose-source/` contains seven normative cases for minimal and full books, metadata conflicts, index
conflicts, malformed chapters, delimiter precedence, escaping, CRLF, a byte-order mark, Unicode normalization, and
astral UTF-16 ranges. Each `expected.json` records features, exact source slices, derived expectations, diagnostics,
and its export gate. `test/source-fixtures.test.js` verifies those records without duplicating the parser implemented
by `P1-02`.

Every physical source file in a case must appear in its manifest. Encoding-only examples may embed source in JSON so
CRLF and byte-order-mark evidence remains visible in review. Adding or changing grammar updates the normative format,
fixtures, their coverage list, and parser tests in the same change.

## Retained and planned unit checks

```bash
npm test
```

The current runner derives from Scribe. P0-05 trimmed discarded feature suites; P0-06 removed stale source-roadmap
citations and optional-oracle references to discarded modules without losing the retained baseline. P1-02 adds exact
fixture-diagnostic comparison, UTF-16 range checks, escaping and nonprinting tests, immutable and pure boundary checks,
a configurable size refusal, and 200 deterministic bounded hostile strings. P1-03 adds strict edit validation,
single-reader integration, exact metadata and suffix preservation, inverse-order equality, CRLF, BOM, astral,
duplicate-identity, stale-source, and ambiguous-unknown-line checks. P1-04 adds pure record, file-limit, fingerprint,
intent, folder-authority, and failure-classification checks. P1-05 adds per-book emergency-record validation, exact
reconciliation decisions, empty-text handling, and 30-day boundary rules. P1-06 adds the full three-way matrix,
newline-only equality, additions, missing files, confirmed-deletion decisions, unique and ambiguous rename evidence,
case and Unicode collision refusal, exact final preflight, archive byte preservation, and package limits. P1-07 adds
structure rejection of the removed broad commands plus native path, symlink, alias, duplicate-owner, release,
permission-loss, UTF-8, file-count, byte-limit, fingerprint, create, replace, delete, move, rollback, interruption, and
watch-coalescing cases. P2-03 adds pure `BookChange` binder derivation, part/chapter index-splice moves, within- and
cross-chapter scene moves with CRLF/BOM preservation, straddling-mark and stale-before refusals, exact inversion, and
pure-module boundary checks. Later Phase 1 suites must add coverage for:

- multi-file transaction planning, interruption, rollback, and stale-before-image refusal;
- packaged-window native dialog and watcher delivery, disk-full recovery, and real user-visible conflict cases;
- XHTML and archive output at byte and structure levels;
- inherited-name rejection, classic-script duplicate globals, local-only assets, and service-worker list agreement.

Critical generators use property or fuzz cases with bounded input. Parsers and archive readers include hostile inputs
that must return a diagnostic or refusal without throwing an unclassified exception.

## Browser checks

```bash
npm run test:browser
```

The dependency-free runner uses an installed Chrome or Chromium, new profiles, temporary HTTP origins, and the exact
CSP from `src-tauri/tauri.conf.json`. The compatibility smoke uses a fixed synthetic HTML project in its virtual-time
startup to check the generic Stage bridge and Markdown shortcuts. The IndexedDB half drives Chrome through its
inherited DevTools pipe, checks first launch and reopening of the Prose starter, uses only Node platform APIs, and
overrides one disposable origin to a 1 KiB quota before attempting a valid maximum-size text record. It also
opens two independent page targets for revision and blocked-upgrade checks. P0-06 validated the starter runner by
changing the title; P1-04 validated concurrency by removing the in-transaction revision refusal and observing the
expected stale-revision failure disappear. P1-05 adds real multi-file autosave, a target close and restart, generation
ordering, immediate binary storage, empty content, last-chapter refusal, intent pause, localStorage failure, failed
transaction retention, soft-delete restore, explicit permanent deletion, and 30-day retention coverage. Clearing the
emergency record before transaction completion produces the expected targeted failure. P1-06 adds Web Crypto
fingerprinting, CRLF-preserving local writes, version-before-load behavior, simultaneous-edit pause, a late-change
preflight refusal, one live folder owner, and explicit ZIP round-trip and unsafe-path refusal. P1-07 reuses native
scan descriptors without rehashing file contents, finalizes recovery identifiers only after the durable final folder
snapshot, and retains those identifiers when a late change makes the final scan fail.

The Books reading preview check (`P2-02`) uses native text input in Chromium and verifies live updates, undo,
unchanged DOM blocks, HTML escaping, omitted private marks, scoped endnote focus, light and dark text and link
contrast, wide and narrow layouts, and temporary hiding in focus mode. The desktop test also resizes the editor
to phone width while colour hints and preview are active. A fresh page opens the saved starter preview from
the service worker cache while the test server drops connections. The Books binder check (`P2-03`) verifies parts,
chapters, and scenes in Chromium, reorders chapters in `book.txt`, moves scenes across chapters through finalized
multi-file intents, undoes both moves byte-for-byte identically, announces moves in the live region, and updates on
live chapter edits.

Later tests expand the command to cover binder and corkboard keyboard movement, find and replace, zoom,
focus order, accessible names, and service-worker update across releases.

Browser tests run against Chromium for the v0.1 support claim. Results from another engine remain additional evidence
and do not extend the supported matrix without a later decision (D-013).

## Desktop checks

```bash
npm run tauri:test
```

The current Rust suite uses fresh temporary selected roots. It covers traversal, absolute and malformed paths,
symlinks, Unicode and case aliases, duplicate ownership and release, permission loss, invalid UTF-8, file-count and
byte limits, stale fingerprints, confined create and replacement, recoverable deletion and move, reverse rollback,
interruption warning, and deterministic 250-millisecond watch coalescing. Structure tests reject the old renderer-path
commands and loopback server and require every narrow command registration. A real dialog, real watcher event through
the webview and disk-full injection remain manual.

Chromium loads a same-origin Tauri bridge fixture under the app CSP to test Books folder controls. It checks that
startup avoids native access, cancelled and rejected choices leave metadata alone, pending recovery stays visible,
release and failed checks require relink, and relinking preserves a prior fingerprint baseline. This fixture
also verifies exact and canonical comparison, binary changes, files on either side, filename collisions, paged
rows, literal filenames, and visible warnings for recovery and unsaved edits. It checks that comparison only
scans, leaving the book revision and baseline unchanged.

The bridge fixture also drives Review relink from baseline approval through applying individual choices. It
checks stale exact bytes, an unrelated change during preflight, recovery and editor lock refusal, newline
preservation, prior versions for loaded files, and saving the baseline before journal finalization.

First-link setup checks differing contents, newline-only agreement, stale exact bytes, both recovery indicators,
an unchanged working-copy revision, scan-only native traffic, and persistence across restart. An attempted
second baseline at the same revision exercises the storage-level refusal independently of the UI.

Recovery tests use actual Linux folders for a reopened grant, exact before-image restore, late external edits,
altered backups, unknown records, and interrupted creates. The Chromium bridge fixture covers baseline matching,
approved restore, and checkpoint-before-finish. It also checks reviewed ZIP export and accepted deletion with
the version and index guards. Chapter typing tests cover parser refusal, mixed newlines, selection, and exact undo.

A release-app smoke on Linux checks starter startup, the chapter edit lock, Reading preview, and opening the
native chooser. Completing a selection and applying recovery through that chooser remain separate manual checks.

## Handoff oracles

The handoff suite builds small novel and non-fiction books plus deliberately broken controls.

1. Byte-level tests inspect the ZIP header, stored `mimetype`, CRCs, entry names, duplicate and traversal prevention,
   package manifest, spine, navigation, XHTML well-formedness, and deterministic order.
2. EPUBCheck runs the valid fixtures and broken controls. The result records its exact version.
3. Scribe at a recorded commit imports the valid fixtures. The comparison checks metadata, parts, chapter order,
   scene breaks, emphasis, quotes, links, and notes, then inspects a Scribe export.
4. Before release, a human opens representative output in every available reading system and records visual limits.

EPUBCheck validity, Scribe compatibility, and reading-system appearance remain three separate claims.

## Change-to-check matrix

| Changed area | Minimum checks | Additional evidence |
| --- | --- | --- |
| Documentation only | `python3 tools/check_docs.py` | Read changed claims against BRIEF and owning documents |
| Pure parser or range logic | Unit and structure suites | Mutation plus bounded fuzz or property cases |
| Browser scripts, CSS, or HTML | Unit, structure, and browser suites | Human check at supported widths, zoom, and themes |
| IndexedDB schema or persistence | Unit and browser suites | Upgrade, interruption, quota, two-tab, backup, and recovery rehearsal |
| Folder sync or Tauri command | Unit, browser where relevant, and Rust suites | Real temporary folder on every supported desktop platform |
| EPUB content or package | Unit suite with EPUBCheck and Scribe configured | Real reading-system check before release |
| DOCX output | Unit suite and LibreOffice oracle | Microsoft Word result when available, labelled with version |
| Service worker or cache | Structure and browser offline suites | Upgrade from the last released version |
| Security boundary | Negative and abuse cases for the affected suite | Targeted review of logs, size limits, and recovery |

## Manual checks before a release

- Create a book, link a dedicated real folder, edit two chapters, close during a pending save, reopen, and recover.
- Edit a linked chapter in another editor; confirm Prose refuses automatic overwrite and each conflict choice preserves
  both revisions.
- Navigate, reorder, and undo with keyboard only; inspect focus, announcements, zoom, reduced motion, and both themes.
- Disconnect storage permission and fill a test filesystem; confirm source files and working copy remain recoverable.
- Send novel and non-fiction fixtures to Scribe, inspect their reading order and notes, then export from Scribe.
- Install and upgrade the PWA in Chromium and the desktop package on Linux (D-013).
- Open release EPUBs in available real reading systems. Record the device, application, and version.

## Performance method

`P2-06` creates deterministic books at 60,000, 120,000, and 200,000 printable words, including long chapters, many
short chapters, notes, boneyards, Unicode, and scene cards. Measure parse, first preview, one-keystroke redraw, binder
build, whole-book search, save, and scene movement. Record median and slowest of at least seven warm runs on the
reference environment before choosing budgets. A budget then becomes a test threshold with documented expected noise.

## Known pitfalls

- A parser test that checks rendered words without checking source ranges can miss destructive splice errors.
- A round-trip equality test can pass after both writer and reader normalize the same source; preservation tests compare
  untouched bytes directly.
- Modification times alone do not detect folder conflicts. Tests need fingerprints and coarse-timestamp cases.
- IndexedDB transactions become inactive when asynchronous work occurs between opening a transaction and issuing its
  requests; prepare data first, then open and populate the transaction synchronously.
- Headless browser success does not prove a real Tauri window, screen reader, service-worker upgrade, or reading system.
- A mutation check breaks only the intended implementation. Reverting a whole file can fail for an unrelated reason.
