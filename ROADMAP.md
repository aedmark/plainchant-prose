# Roadmap

Item IDs are permanent: `P<phase>-<nn>`. Never renumber them. `[ ]` is open, `[~]` is owned and in progress, `[x]`
is done, and `[-]` is dropped with its reason and decision. A completed item records its evidence and date.

Each gate is executable evidence. Passing a gate proves only the claims named by its checks.

## Phase 0: Repository and lineage

Goal: establish a truthful project repository and a testable static application shell.

- [x] P0-01 Adopt the Manifold for Plainchant Prose: replace the template placeholders with the product blueprint,
  decisions, roadmap, test plan, security boundaries, and handoff. Evidence: `python3 tools/check_docs.py` (2026-11-12).
- [x] P0-02 Establish Git on `master` with `origin` at `https://github.com/aedmark/plainchant-prose.git`, add ignore
  rules for local tools and generated output, verify the D-014 licence, and record the repository state in HANDOFF.
  Evidence: existing baseline commit `5f04650`, `git remote -v`, clean documentation check, and maintainer-authorized
  commit and push (2026-11-13).
- [x] P0-03 Copy the known-green Plainchant Scribe application, tests, fonts, icons, and Tauri shell from
  `e2b22186a481afb6b0180d0883ce21d393ae7352`; write `docs/archive/plainchant-lineage.md` with the Scribe foundation,
  the later Plainchant writing source, relevant decisions, removal targets, and inherited traps (D-016). Evidence:
  copied-file blob comparison, `npm test` (313/313), and `cargo test --manifest-path src-tauri/Cargo.toml` (15/15),
  with loopback and installed external-oracle access allowed (2026-11-13).
- [x] P0-04 Rename product, storage, cache, manifest, package, and Tauri identifiers to Plainchant Prose; replace the
  global Tauri object with imported internals, add a strict page CSP, and add a structure check that fails if inherited
  product identifiers return outside the lineage record (proposed D-008, D-016, D-017). Evidence: `npm test`
  (314/314), `cargo test --manifest-path src-tauri/Cargo.toml` (15/15), and a headless Chrome CSP smoke test that loaded
  the example Stage bridge with no violations (2026-11-13).
- [x] P0-05 Remove Scribe-only layout, cover, font, reader, fixed-layout, store-checking, and publication UI while
  keeping the multi-file project, Markdown, EPUB export, versions, library, find, offline, and native-folder
  foundations. Every removal has a structure guard and the retained baseline stays green. Evidence: `npm test`
  (197/197), `cargo test --manifest-path src-tauri/Cargo.toml` (5/5), and an exact-CSP headless Chrome smoke test that
  loaded the retained Stage bridge with no errors or policy violations (2026-11-14).
- [x] P0-06 Adapt the inherited Node, structure, and Rust tests to the trimmed Prose shell; add a headless Chromium
  runner with a disposable profile and make optional tools print "not run" with a reason when absent. Evidence:
  `npm test` (198/198 with LibreOffice; EPUBCheck and Ace reported `not run`), an explicit all-oracle skip run
  (197/197 with three named reasons), `npm run test:browser` (1/1 under the exact CSP, plus an expected failure after a
  deliberate title mutation), and `npm run tauri:test` (5/5) (2026-11-14).

**Gate 0:** the trimmed static shell opens with no network request, the retained pure modules run under Node, inherited
names and removed features are absent, the service-worker file list agrees with the page, the page has a strict CSP,
and all configured baseline checks report a final status.

## Phase 1: Format, book model, and durable working copy

Goal: open, edit, recover, and safely synchronize a multi-file book without reformatting untouched source.

- [x] P1-01 Specify the complete Prose source grammar with fixtures: `book.txt`, `#` chapter titles, `##` through
  `######` section headings, scene breaks, synopses, notes, boneyards, emphasis, quotes, and footnotes (D-010, D-011,
  D-018). Evidence: normative `docs/SOURCE_FORMAT.md`, seven fixture cases, `npm test` (202/202, including four
  fixture-consistency checks), and `python3 tools/check_docs.py` (2026-11-14).
- [x] P1-02 Build a pure parser that returns source ranges, diagnostics, book metadata, parts, chapters, scenes,
  printable blocks, notes, and footnotes. Rendering always escapes writer text; malformed marks remain editable.
  Evidence: `src/prose.js`, `npm test` (218/218 including exact fixture diagnostics, bounded hostile cases, and pure
  boundary checks), an expected 214/215 failure after disabling less-than escaping, and
  `python3 tools/check_docs.py` (2026-11-14).
- [x] P1-03 Build the pure book-index reader and range-splice writer. It preserves spacing, comment-like unknown lines,
  unknown metadata, and untouched source; an order edit changes only the recognized ordered-file span (D-019).
  Evidence: `src/book-index.js`, `src/splice.js`, `npm test` (229/229 including exact inverse and untouched-source
  checks), an expected mutation failure after weakening stale-source refusal, and `python3 tools/check_docs.py`
  (2026-11-15).
- [x] P1-04 Design and implement the multi-file IndexedDB schema for books, files, versions, targets, folder links, and
  handoff records. Include upgrade, rollback or recovery, quota-failure, and two-tab tests before adopting the schema.
  Evidence: D-020, `src/store-schema.js`, the v3 adapter in `src/store.js`, `npm test` (238/238), and two consecutive
  `npm run test:browser` runs (starter 1/1 and IndexedDB 13/13 in Chrome 157), including v2 preservation, forced
  upgrade rollback, atomic abort, intent recovery, corrupt and unknown data preservation, actual quota exhaustion,
  two-tab revision serialization, blocked upgrade, and version-change closure (2026-11-15).
- [x] P1-05 Implement debounced autosave, a synchronous emergency buffer, 30-day soft-delete recovery, and crash
  reconciliation for all dirty book files. Empty editor state never destroys the last durable chapter. Evidence:
  D-021, `src/book-recovery.js`, `src/app/book-persistence.js`, `npm test` (243/243), `npm run test:browser` (starter
  1/1 and persistence 25/25 in Chrome 157), and an expected mutation failure when the emergency record cleared before
  a failed IndexedDB transaction (2026-11-15).
- [x] P1-06 Implement Tauri folder linking and conflict decisions with canonical newlines and content fingerprints.
  The app never overwrites a file changed outside Prose; missing, added, renamed, and simultaneous edits produce
  explicit choices. Browser books use explicit import and export instead of persistent directory handles (D-012).
  Evidence: D-022, `src/filesync.js`, `src/app/book-sync.js`, `src/book-archive.js`, the Node sync and archive suites,
  and real-Chromium SHA-256, late-change, version-before-load, one-owner, and explicit-transfer cases (2026-11-15).
- [x] P1-07 Implement narrow Tauri commands for native folder selection, reading, writing, and watching. Commands
  accept only canonical paths under a folder selected in a native dialog, enforce size limits, and expose no shell.
  Evidence: accepted D-008 and D-023, `src-tauri/src/native_books.rs`, `src/app/tauri-book-folder.js`, 16 Rust
  temporary-folder tests, 257/257 Node and structure tests, and Chromium synchronization recovery-finalization cases
  (2026-11-15).

**Gate 1:** a fixture book opens from a real folder, edits one chapter, reloads from IndexedDB, writes only the changed
range, survives a forced-close recovery, and refuses to overwrite a simulated external change. Unit, browser, and Rust
tests cover the same path.

## Phase 2: Core writing experience

Goal: make a 120,000-word book comfortable to navigate and edit while keeping source visible and recoverable.

- [x] P2-01 Adapt the plain-text editor, typing helpers, colour hints, undo-preserving edit path, and focus mode to the
  Prose grammar. Colour hints switch off with a visible reason if their layout diverges from the textarea.
  The emphasis slice adapts the Bold and Italic actions from Plainchant Web commit
  `f36ef12325282e852e03cc984248c649a85ecafe` as chapter source commands (D-024).
  The Books workspace imports a book ZIP, opens chapter editing with one editable tab per book, and saves exact
  source through the working-copy session (D-025, D-026). It opens the startup sample and keeps legacy project access
  behind an explicit route (D-027, D-028). Focus mode keeps the chapter and save controls in view (D-029).
  Parser-derived colour hints restore the plain textarea on measured layout drift (D-030).
  Desktop Link and Relink select a folder and surface pending recovery (D-031). Compare copies reports differences
  against the saved working copy (D-032). Review relink requires writer approval and a choice for every
  difference, then applies reviewed copies through exact preflights (D-033, D-035). First-link setup saves
  the initial baseline after the writer confirms the copies agree (D-036). Review recovery can finish a
  matching sync or restore verified before images after restart (D-037). Chapter shortcuts insert scene
  breaks, author notes, and cut-text marks through the undo path (D-038). Relink can accept a folder
  deletion into a versioned working copy or save the working copy to a separate ZIP (D-039).
- [x] P2-02 Build the live reading preview from the parser output, with incremental redraw and accessible light and
  dark themes. Preview contains no non-printing note, boneyard, or synopsis text. Books shows it beside the editor
  on wide screens and below it on narrow screens. Chromium checks private marks, live edits, undo, reused blocks,
  footnote navigation, keyboard focus, layout, and theme contrast (D-034).
- [x] P2-03 Build the binder from `book.txt` and parsed scenes. Parts and chapters reorder through index splices;
  scenes reorder through source-range moves within or across chapter files, with one undoable transaction.
  Evidence: `src/book-change.js`, `src/app/book-binder-ui.js`, `ProsePersistence.applyChange` in
  `src/app/book-persistence.js`, `npm test` (273/273 including `test/book-change.test.js` and an expected stale-before
  mutation failure), `npm run test:browser` (1/1 compatibility and 48/48 storage and app checks in Chromium 158), and
  `CARGO_NET_OFFLINE=true npm run tauri:test` (18/18) (2026-11-28, D-040).
- [x] P2-04 Build the corkboard from scene synopses. Cards without a synopsis remain visible; drag and keyboard
  reordering share the binder transaction and announce the result to assistive technology.
  Evidence: `src/app/book-corkboard-ui.js`, printable `excerpt` in `src/book-change.js`, `npm test` (274/274 including
  `test/book-change.test.js` and an expected excerpt mutation failure), `npm run test:browser` (1/1 compatibility and
  49/49 storage and app checks in Chromium 158), and `CARGO_NET_OFFLINE=true npm run tauri:test` (18/18)
  (2026-11-28, D-041).
- [x] P2-05 Implement find and replace across ordered chapter files. Preview matches are derived; replacements are
  previewed, range-checked, and committed as one recoverable multi-file transaction.
  Evidence: `BookChange.findInBook` and `BookChange.planReplace` in `src/book-change.js`, `src/app/book-find-ui.js`,
  derived match highlighting in `src/app/book-preview-ui.js`, `npm test` (275/275 including `test/book-change.test.js`
  and an expected stale-range mutation failure), `npm run test:browser` (1/1 compatibility and 50/50 storage and app
  checks in Chromium 158), and `CARGO_NET_OFFLINE=true npm run tauri:test` (18/18) (2026-11-28, D-042).
- [x] P2-06 Establish performance fixtures at 60,000, 120,000, and 200,000 words; measure parse, redraw, search,
  binder, and save latency on a recorded reference environment before setting budgets.
  Evidence: `test/perf-fixtures.js`, `test/perf.js`, `npm test` (276/276 including `test/perf-fixtures.test.js` and an
  expected word-count mutation failure), and `npm run test:perf` (all 10 120,000-word budgets within limits over 7
  warm runs in Node v22.23.5 and Google Chrome 158.0.8127.88) (2026-11-28, D-043).

**Gate 2:** a keyboard-only user creates a chapter, writes and previews marked text, finds a phrase across the book,
moves a scene, undoes the move, reloads, and sees identical source. The 120,000-word fixture stays within the measured
budgets recorded in HANDOFF.

## Phase 3: Scribe handoff

Goal: turn a Prose book into a valid EPUB 3.3 that Plainchant Scribe imports without manual cleanup.

- [x] P3-01 Build pure chapter-to-XHTML conversion. It maps chapter headings, paragraphs, quotes, emphasis, scene
  breaks, and notes; writer text is escaped and raw HTML never passes through.
  Evidence: `src/prose-xhtml.js`, `npm test` (280/280 including `test/prose-xhtml.test.js` with `XmlAst.parse` and
  `Xhtml.check` verification and an expected escaping mutation failure), `npm run test:browser` (1/1 and 50/50), and
  `CARGO_NET_OFFLINE=true npm run tauri:test` (18/18) (2026-11-28, D-044).
- [x] P3-02 Convert footnotes to the note structure Scribe accepts, after verifying current Scribe behaviour against a
  pinned source commit and fixtures. Missing, duplicate, and unused labels produce source-located diagnostics.
  Evidence: `ProseXhtml.notesDocument` and `ProseXhtml.footnoteDiagnostics` in `src/prose-xhtml.js` matching Scribe
  commit `d867df4c3edc1a5006686704e995df2c1eea9af4` (`BookNotes`), `npm test` (284/284), and `npm run test:scribe`
  (2026-11-28, D-045).
- [x] P3-03 Generate the EPUB 3.3 container, package document, navigation document, stylesheet, and ordered XHTML
  chapters from `book.txt`. Reuse copied Scribe packaging code only with recorded lineage and adaptation tests.
  Evidence: `src/epub-handoff.js` reusing `BookTemplate`, `BookExport`, and `Zip` from Scribe lineage commit
  `e2b22186a481afb6b0180d0883ce21d393ae7352`, `test/epub-handoff.test.js` (including an expected export-gate mutation
  failure), and `npm test` (284/284) (2026-11-28, D-045).
- [x] P3-04 Run every generated fixture through EPUBCheck when available; the suite reports the exact version or
  "not run." Plant malformed controls so the oracle is proven capable of failing.
  Evidence: `test/handoff-fixtures.js` and `test/epubcheck.test.js` reporting `EPUBCheck v5.4.0` (292/292 passed
  including novel, non-fiction, and planted malformed controls) and default `skip epubcheck: not run` when
  unconfigured (284/284) (2026-11-28).
- [x] P3-05 Import each handoff fixture into Plainchant Scribe at a recorded commit, export it again, and compare
  structure. Record which properties Scribe preserves, normalizes, or restyles.
  Evidence: `test/scribe-compat.js` (`npm run test:scribe`) against Scribe `d867df4c3edc1a5006686704e995df2c1eea9af4`,
  verifying metadata, parts, reading order, headings, `<hr/>`, emphasis, quotes, `noteref`/`endnote` links, and
  EPUBCheck v5.4.0 on Scribe re-exports (2026-11-28, D-045).
- [x] P3-06 Record each successful handoff in IndexedDB with the source revision fingerprint, time, output name, and
  Scribe compatibility commit. Later edits show that the sent version is stale; Prose does not merge Scribe edits.
  Evidence: `src/app/book-handoff-ui.js`, `#book-handoff-modal` and `#bookHandoffStatus` in `app.html`, and
  `verifyBookHandoff` in `npm run test:browser` (1/1 compatibility and 51/51 storage and app checks in Chromium 158)
  (2026-11-28, D-045).

**Gate 3:** the example novel and non-fiction fixtures pass EPUBCheck, open in Scribe with correct metadata, parts,
chapter order, scene breaks, emphasis, quotes, and notes, and survive Scribe export. The evidence records tool versions.

## Phase 4: Writing aids and secondary exports

Goal: add high-value drafting aids without placing manuscript truth in an opaque project format.

- [x] P4-01 Implement chapter, scene, selection, and book word counts from printable text; define the word boundary
  rule in tests.
  Evidence: `src/stats.js` (`WORD_PATTERN`, `countWords`, `countChapter`, `countSelection`, `countBook`),
  `src/app/book-stats-ui.js`, `npm test` (289/289 including `test/stats.test.js` and an expected word-boundary
  mutation failure), `npm run test:browser` (1/1 compatibility and 52/52 storage and app checks in Chromium 158),
  and `CARGO_NET_OFFLINE=true npm run tauri:test` (18/18) (2026-11-28, D-046).
- [x] P4-02 Implement optional book and chapter targets plus daily history in IndexedDB (D-007). Failure to load
  statistics never blocks opening or editing the manuscript; v0.1 documents that moving only the book folder leaves
  this history behind.
  Evidence: `src/stats.js` (`localDateKey`, `normalizeTargetRecord`, `updateTargets`, `recordDailyProgress`,
  `computeStreak`, `summarizeTargets`), `Store.loadTarget` (`src/store.js`), `src/app/book-stats-ui.js`,
  `#book-targets-modal` (`app.html`), `npm test` (292/292 including `test/stats.test.js` and an expected
  streak-qualification mutation failure), `npm run test:browser` (1/1 compatibility and 53/53 storage and app checks in
  Chromium 158 including `verifyBookTargets` failure-isolation proof), and `CARGO_NET_OFFLINE=true npm run tauri:test`
  (18/18) (2026-11-28, D-047).
- [x] P4-03 Adapt versions to multi-file transactions with manual snapshots, retention, and scene-aware comparison.
  Restore previews every affected file and creates a version of the state it replaces.
  Evidence: `src/book-versions.js` (`makeRecord`, `due`, `prune`, `diffLines`, `compareChapterScenes`, `compareBooks`,
  `planRestore`), `src/app/book-versions-ui.js`, `#book-versions-modal` (`app.html`), `npm test` (297/297 including
  `test/book-versions.test.js` and an expected named-snapshot retention mutation failure), `npm run test:browser`
  (1/1 compatibility and 54/54 storage and app checks in Chromium 158 including `verifyBookVersions` and
  `verifyBookVersionDiskGuard`), and `CARGO_NET_OFFLINE=true npm run tauri:test` (18/18) (2026-11-28, D-048).
- [x] P4-04 Adapt narration estimates to prose reading rates, with a documented default and user setting. Estimates
  never enter source files.
  Evidence: `src/narration.js` (`DEFAULT_WPM = 150`, `MIN_WPM = 80`, `MAX_WPM = 400`, `normalizeWpm`,
  `estimateSeconds`, `formatDuration`, `estimateChapter`, `estimateBook`), `narrationWpm` setting in
  `src/app/settings.js`, `src/app/book-stats-ui.js` (`#bookCountNarration`, `#bookNarrationWpmInput`,
  `#bookNarrationBook`), `npm test` (301/301 including `test/narration.test.js` and an expected reading-rate
  mutation failure), `npm run test:browser` (1/1 compatibility and 55/55 storage and app checks in Chromium 158
  including `verifyBookNarration` reload persistence and unchanged source bytes), and `CARGO_NET_OFFLINE=true npm run
  tauri:test` (18/18) (2026-11-28, D-049).
- [x] P4-05 Export one combined Markdown manuscript without notes, synopses, or boneyards unless the export dialog
  explicitly includes them. The book folder remains unchanged.
  Evidence: `src/markdown-export.js` (`DEFAULT_OPTIONS`, `fileName`, `build`), `src/app/book-export-ui.js`,
  `#book-export-modal` (`app.html`), `npm test` (305/305 including `test/markdown-export.test.js` and an expected
  default-notes mutation failure), `npm run test:browser` (1/1 compatibility and 56/56 storage and app checks in
  Chromium 158 including `verifyBookMarkdownExport`), and `CARGO_NET_OFFLINE=true npm run tauri:test` (18/18)
  (2026-11-28, D-050).
- [x] P4-06 Export `.docx` for editors and agents. Record the selected minimal OOXML scope, test the archive as hostile
  output input, and compare with LibreOffice when available. Adding a library requires maintainer approval.
  Evidence: `src/docx-export.js` (`OOXML_SCOPE`, `fileName`, `buildFiles`, `build`) using existing `Prose`, `XmlAst`,
  and `Zip` with no external dependencies, `#bookExportDocxBtn` in `src/app/book-export-ui.js` and `app.html`,
  `npm test` (309/309 including `test/docx-export.test.js` hostile `Docx.read` self-parse, LibreOffice `26.8.3.1`
  txt/docx oracle conversion, and an expected XML-escaping mutation failure), `npm run test:browser` (1/1
  compatibility and 57/57 storage and app checks in Chromium 158 including `verifyBookDocxExport`), and
  `CARGO_NET_OFFLINE=true npm run tauri:test` (18/18) (2026-11-28, D-051). **Gate 4** passed across `P4-01`–`P4-06`.

**Gate 4:** counts, targets, versions, compare, narration, combined Markdown, and DOCX operate on the same fixture and
survive reload. Restoring a version cannot silently overwrite a newer disk change.

## Phase 5: Installation, accessibility, and release

Goal: ship a recoverable, accessible browser application and Tauri desktop application as version `0.1.0`.

- [x] P5-01 Complete the installable offline web application: manifest, update-safe network strategy, cache migration,
  and offline browser tests. No asset loads from another host.
- [x] P5-02 Complete Tauri v2 packaging for Linux (D-013); use a strict content-security policy, disable the global
  Tauri object, and test every native allow-list.
- [x] P5-03 Complete keyboard, focus, screen-reader naming, reduced-motion, zoom, and theme-contrast checks. Record
  manual results separately from automated accessibility claims.
- [x] P5-04 Exercise quota exhaustion, corrupt IndexedDB, missing folders, permission revocation, disk-full writes,
  interrupted multi-file saves, hostile Markdown, oversized files, and malicious folder layouts.
- [x] P5-05 Run release fixtures through Chromium, the Linux desktop package, EPUBCheck, Scribe, and the available
  reading systems; record exact versions and name unsupported or untested platforms (D-013).
- [x] P5-06 Write user help for the source format, folder backups, conflict choices, restore, handoff ownership, and
  late revisions. Help describes only implemented behaviour.
- [x] P5-07 Cut `0.1.0` only after every earlier gate passes or the maintainer explicitly accepts a named limitation;
  confirm GitHub private vulnerability reporting is enabled (D-015), publish an acknowledgement window, and update the
  changelog, handoff, security support table, and release evidence.
- [x] P5-08 Retire the inherited HTML/CSS/JS workspace, Stage, Inspector, and web-only assets once Prose owns its
  supported book workflows. Preserve an explicit recovery or export path for saved legacy projects before removing
  access to them. Keep shared modules that the manuscript and Scribe handoff workflows still use.

## Phase 6: Later candidates

This phase is uncommitted. Each item needs a fresh decision after `0.1.0` evidence exists.

- [ ] P6-01 Design a shared, versioned suite API for stable parser-independent utilities used by Plainchant, Scribe,
  Web, and Prose. Measure actual copied-code drift first; do not extract directly from one product's app globals.
- [ ] P6-02 Investigate a Scribe chapter-replace workflow for late Prose revisions, with a preview, identity rules,
  layout-preservation tests, and explicit ownership transfer. Prose remains one-way until accepted.
- [ ] P6-03 Evaluate a one-file-per-scene storage option only if real books show that range moves are unsafe or too
  slow. Migration requires explicit maintainer approval and a reversible conversion.
- [ ] P6-04 Evaluate searchable research and richer citation tooling after v0.1 user work tests the ignored
  `research/` convention and footnote-only interpretation (D-011).
- [ ] P6-05 Design an explicit portable backup for IndexedDB-only targets, streaks, versions, and handoff history after
  the v0.1 schema and real book sizes are known (D-007).
