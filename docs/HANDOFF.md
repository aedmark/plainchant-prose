# Session handoff

Read this first when resuming work. Rewrite Current state when the repository changes materially or work pauses. The
session log is append-only; permanent rules live in the linked owner documents.

Protocol: [AGENTS.md](../AGENTS.md). Plan: [ROADMAP.md](../ROADMAP.md). Architecture:
[ARCHITECTURE.md](ARCHITECTURE.md). Decisions: [DECISIONS.md](DECISIONS.md). Tests: [TESTING.md](TESTING.md).
Security: [SECURITY.md](SECURITY.md). Changes: [CHANGELOG.md](CHANGELOG.md). History: [archive/](archive/README.md).

## Current state

_Last updated: 2026-11-29, session 46, on `master` tracking `origin/master`. P1-07 is complete at `0bd72be`.
Phase 2, Phase 3, Phase 4 (Gate 4), and Phase 5 (`P5-01`–`P5-08`) are complete (`D-057`, `D-058`), and `0.1.0` is
released as tag `v0.1.0`._

**Session owner:** Codex, Phase 2 writing experience.

**Where things stand:** `BRIEF.md` remains the maintainer-owned source. Prose uses `.md` chapters, an ignored optional
`research/` directory, IndexedDB-only history, Tauri-only linked folders, and Linux desktop plus Chromium browser or
PWA support. The renamed and trimmed Scribe foundation comes from commit
`e2b22186a481afb6b0180d0883ce21d393ae7352`; its provenance is in `docs/archive/plainchant-lineage.md`. P1-01 defines
the source grammar and fixtures. P1-02 parses immutable ranged books and renders escaped preview HTML. P1-03 adds the
sole lossless `book.txt` reader, strict splices, and stale-source-checked order planning. P1-04 adds pure storage rules
and an IndexedDB v3 adapter for separate books, files, versions, intents, targets, folder metadata, and handoffs. P1-05
adds pure recovery and retention rules plus a callable browser persistence session for all dirty book files. The
retained shell uses v2 stores. Add bold and Add italic use the Prose parser and shared undo path for open `.md` files
(D-024). P1-06 adds pure three-way folder decisions, a callable path-free synchronization coordinator, and an
explicit bounded ZIP for Chromium or PWA book transfer. P1-07 replaces the inherited broad native project-folder
commands and loopback server with opaque selected-root
authority, bounded native scans, exact preflighted mutations, recoverable rollback, and coalesced watch notifications.

**Verified** (2026-11-29; Linux `7.3.6-3-cachyos`, Node `v22.23.5`, Python `3.14.10`, Google Chrome `158.0.8127.88`, `rustc 1.99.1`, `cargo 1.99.1`, `tauri-cli 2.12.4`, OpenJDK `27.0.1.1`, `EPUBCheck v5.4.0`, `DAISY Ace 1.4.6`, Scribe `d867df4c`, `LibreOffice 26.8.3.1`, `Calibre 9.19`)

| Suite | Result |
| --- | --- |
| `npm test` (with `EPUBCHECK_JAR` & `ACE_CLI`) | **284/284 passed** after `P5-08` (`275/275` default without optional jars; `EPUBCheck v5.4.0`, `DAISY Ace 1.4.6`, and `LibreOffice 26.8.3.1` passed when configured) |
| `npm run test:release` | **All channels passed** across novel and non-fiction release fixtures (`EPUBCheck v5.4.0`, `DAISY Ace 1.4.6`, Scribe `d867df4c`, `LibreOffice 26.8.3.1`, `Calibre 9.19`, Chromium `158.0.8127.88`, and `Plainchant Prose_0.1.0_amd64.deb`) |
| `npm run test:browser` | **1/1 compatibility and 70/70 storage, app, PWA, accessibility, and abuse checks passed** in a disposable Chrome profile under the exact CSP |
| `CARGO_NET_OFFLINE=true npm run tauri:test` | **27/27 passed** on temporary Linux folders plus `RuntimeAuthority` and bundle payload checks |
| `python3 tools/check_docs.py` | **0 errors, 0 warnings in 15 files** |

**What works**

- The source grammar, immutable ranged parser, escaped renderer, export gate, and lossless `book.txt` splice planner
  preserve CRLF, byte-order marks, unknown source, and exact ranges.
- IndexedDB v3 separates books, files, versions, intents, targets, folder metadata, and handoffs while preserving v2.
  Serialized revisions, emergency text, atomic versions, recoverable intents, and explicit deletion cover failure and
  restart states without destructive repair.
- Folder decisions compare last-synced, IndexedDB, and disk SHA-256 snapshots. Canonical equality changes newlines
  only; unresolved additions, deletions, simultaneous edits, aliases, and renames pause every mutation.
- The sync session requires one in-memory authority per book, repeats exact preflights, versions before external loads,
  and stores display metadata and bounded fingerprints without native paths or grants.
- Tauri folder selection returns an opaque process-only authority. Rust retains the canonical root and owning book,
  confines managed paths through Linux `openat2`, hashes scans natively, and rejects traversal, symlinks, normalized
  aliases, duplicate owners, invalid text, permission loss, stale fingerprints, and configured limits.
- Native create, replace, delete, and move operations retain journals and before images until the final folder scan
  and IndexedDB link snapshot are durable. Exact rollback refuses a later external edit; restart reports pending
  recovery without expiring it.
- Watch events expose only authority and generation, coalesce at 250 milliseconds, and request a full scan. The broad
  renderer-path project commands and loopback asset server are removed; the unrelated EPUB Save dialog remains.
- The Books workspace imports a bounded ZIP into IndexedDB. It opens saved source, permits one editable tab per book,
  and autosaves chapter edits without normalizing untouched source. Import retains no browser directory handle.
- An empty library opens *The Lantern at Low Tide*. Help reopens the same working copy and keeps sample edits.
- Reading preview follows the selected chapter and its live edits, omits private marks, and opens offline.

**Not verified**

- Folder selection completion and native synchronization through the release window remain unverified.
- Unsupported/untested targets (`D-013`): Windows, macOS, Firefox, Safari, mobile browsers, Linux `.rpm` (`rpmbuild`
  absent), `.AppImage` (`appimagetool` absent), interactive Calibre `ebook-viewer` GUI visual inspection, Foliate,
  Apple Books, Kindle, Kobo, Thorium, and Readium.
- The Linux release smoke opened the native chooser. Packaged watcher delivery, real filesystem-mount exhaustion, manual
  accessibility (Orca / AT-SPI2, physical keyboard-only walkthrough, 200% OS zoom, forced-colors, and IME + AT), and
  interactive GUI reading-system checks remain unverified.

**Gotchas for the next session**

- The inherited studio sits behind the legacy project library. Its v2 stores remain for compatibility and recovery.
  Use `Store.openBooks` and the v3 book APIs for Prose books. `P5-08` tracks removal of the studio runtime.
- Prose uses `bookVersions`, `bookVersionFiles`, and `src/app/book-persistence.js`. The compatibility runtime
  retains its separate `versions` store and `src/app/persistence.js` adapter.
- `.plainchant-prose-recovery/` is a reserved native recovery area. Use Review recovery for verified restore
  or finalization. Unrecognized records stay available for manual recovery (D-037).
- The retained generic desktop folder buttons now explain that broad project-folder access is disabled. They do not
  call removed path-based commands. `ProseNativeFolders` is the supported Tauri adapter.
- `BookArchive` provides browser book transfer. Linked directory access uses `ProseNativeFolders` in Tauri.
- Installed external binaries and loopback tests can be blocked by the workspace sandbox even when present. Record
  that refusal separately from an absent optional oracle.

## Next steps

1. Evaluate Phase 6 candidates (`P6-01`–`P6-05`) as separate decisions after `0.1.0`.

**Reference performance (2026-11-28; Linux 7.3.6-3-cachyos x64, Ryzen 9 7900X, Node v22.23.5, Chrome 158.0.8127.88; 7 warm runs):**

- 120,000 words (Node): `parseBook` 134.83 ms median (154.72 ms slowest, budget 350/500); `parseLongChapter` 12.59 ms (17.36 ms, 35/50); `firstPreviewHtml` 0.45 ms (0.47 ms, 5/10); `binderBuild` 139.64 ms (147.48 ms, 350/500); `wholeBookSearch` 2.84 ms (3.23 ms, 15/25); `sceneMove` 168.73 ms (176.15 ms, 450/600).
- 120,000 words (Chromium): `browserFirstPreview` 24.70 ms (31.00 ms, 75/120); `browserKeystrokeRedraw` 12.00 ms (14.80 ms, 30/50); `browserSave` 4.00 ms (12.50 ms, 30/60); `browserSceneMove` move+undo 545.60 ms (576.70 ms, 1,300/1,800).

## Open questions for maintainers

- Q-008 is answered in D-033. D-037 records the maintainer's after-restart recovery checks.

## Session log

Earlier completed sessions are in [the November 2026 archive](archive/SESSION_LOG_2026_11.md).

### Session 46: 2026-11-29: retire legacy Studio workspace and prepare 0.1.0 release (P5-08, P5-07)

**Changed:** Executed `P5-08` (`D-057`): deleted 28 retired Studio `src/app/*.js` scripts, `src/vendor/prism/`, 10
retired `src/*.js` modules, 4 obsolete tests, and the Prism `LICENSE` notice; added `src/app/legacy-recovery-ui.js`
for explicit v2 legacy ZIP export and deletion; moved `slugifyTitle` to `src/app/core.js`; slimmed `app.html`,
`src/shortcuts.js`, `src/app/settings.js`, `src/app/help.js`, `src/app/dialogs.js`, `src/app/book-library-ui.js`, and
`src/app/main.js`; and bumped `sw.js` to `plainchant-prose-v15`. Executed `P5-07` (`D-058`): confirmed GitHub private
vulnerability reporting (`D-015`) with a 7-day acknowledgement window and `0.1.x` support table in `docs/SECURITY.md`,
cut `0.1.0` in `docs/CHANGELOG.md` with maintainer-accepted limitations, and marked `P5-07` and `P5-08` `[x]` in
`ROADMAP.md` (no commit, tag, or push performed).

**Verified:** `CARGO_NET_OFFLINE=true cargo tauri build --bundles deb -- --offline` rebuilt `Plainchant
Prose_0.1.0_amd64.deb` (`5.15 MiB`); `CARGO_NET_OFFLINE=true npm run tauri:test` passed `27/27`; `npm test` (with
`EPUBCHECK_JAR` and `ACE_CLI`) passed `284/284`; `npm run test:browser` passed `1/1` (`test/browser.js`) and `70/70`
(`test/store-browser.js`); `npm run test:release` passed all channels; `python3 tools/check_docs.py` passed with `0`
errors and `0` warnings; `git diff --check` passed.

### Session 45: 2026-11-29: write user help for implemented Prose workflows (P5-06)

**Changed:** Created [USER_GUIDE.md](USER_GUIDE.md) covering implemented behaviour for source format, folder backups
and working copies, conflict choices, restore and interrupted writes, handoff ownership, and late revisions.
Restructured `#help-modal` in `app.html` around those six sections, updated `index.html` and `README.md` to reflect
implemented v0.1 workflows and link `docs/USER_GUIDE.md`, added `USER_GUIDE.md` to `docs/README.md`, and added `P5-06`
checks in `test/structure.test.js`.

**Verified:** `npm test` passed `316/316` (`epubcheck` and `ace` skipped in default run), `npm run test:browser` passed
`1/1` and `70/70` in Google Chrome `158.0.8127.88`, `CARGO_NET_OFFLINE=true npm run tauri:test` passed `27/27`,
`python3 tools/check_docs.py` passed with 0 errors and 0 warnings, and `git diff --check` passed.

### Session 44: 2026-11-29: complete release-fixture verification matrix (P5-05)

**Changed:** Rebuilt `Plainchant Prose_0.1.0_amd64.deb` (`5.24 MiB`), created `test/release-verify.js` and
`"test:release"` in `package.json` (`D-056`), and recorded exact verified tool versions and unsupported/untested targets
in `docs/DECISIONS.md` (`D-056`), `docs/TESTING.md`, and `docs/HANDOFF.md`.

**Verified:** `npm run test:release` passed across pure exports, `EPUBCheck v5.4.0` (OpenJDK `27.0.1.1`), `DAISY Ace
1.4.6`, read-only `Plainchant Scribe d867df4c`, `LibreOffice 26.8.3.1`, `Calibre 9.19` CLI (`ebook-meta` /
`ebook-convert`), live `Google Chrome 158.0.8127.88`, and `Plainchant Prose_0.1.0_amd64.deb` (`desktop-file-validate`,
ELF, `512x512` icon, `dist/sw.js` parity). `npm test` (with `EPUBCHECK_JAR` and `ACE_CLI`) passed `324/324`;
`npm run test:browser` passed `1/1` and `70/70`; `CARGO_NET_OFFLINE=true npm run tauri:test` passed `27/27`;
`python3 tools/check_docs.py` and `git diff --check` passed. Unsupported/untested (`D-013`): Windows, macOS, Firefox,
Safari, mobile browsers, `.rpm`, `.AppImage`, interactive WebKitGTK chooser/watcher click-through, interactive Calibre
`ebook-viewer` GUI, Foliate, Apple Books, Kindle, Kobo, Thorium, and Readium.

### Session 43: 2026-11-29: harden native/domain/browser failure and abuse matrix (P5-04)

**Changed:** Hardened `src-tauri/src/native_books.rs` (`read_confined` `O_NONBLOCK`, regular-file check
`folder-entry-unsupported`, pre-allocation size cap, `MAX_RESEARCH_DEPTH = 32` `folder-path-too-deep`, `folder-missing`
on missing-root `scan()`, and `ENOSPC` temp/recovery cleanup in `confined_replace`, `create_file_at`, `persist_recovery`,
and `NativeBookState::write` with `folder-disk-full`), mapped `folder-missing` and `folder-disk-full` in
`src/app/book-folder-ui.js`, and documented `D-055`. Added 5 Rust failure/abuse tests (`27/27`), created
`test/abuse-matrix.test.js` (`315/315`), and added 3 Chromium abuse checks in `test/store-browser.js` (`70/70`,
setting `Storage.overrideQuotaForOrigin` before the origin's first IndexedDB open).

**Verified:** `CARGO_NET_OFFLINE=true npm run tauri:test` passed 27/27 (plus an expected `confined_replace` temp-unlink
mutation failure). `npm test` passed 315/315 (`epubcheck` and `ace` skipped). `npm run test:browser` passed 1/1 and
70/70 in Google Chrome `158.0.8127.88`. `python3 tools/check_docs.py` and `git diff --check` passed. Real
filesystem-mount exhaustion remains environment-dependent.

### Session 42: 2026-11-29: complete Books accessibility fixes and automated Chromium checks (P5-03)

**Changed:** Added `.skip-link` to `#bookChapterSurfaces` (`tabindex="-1"`) and explicit `aria-label`s on
`#bookFindCaseBtn`, `#bookTargetMeter`, and `#bookChapterTargetMeter` in `app.html`; added `.skip-link`,
`.modal-overlay :focus-visible`, `@media (prefers-reduced-motion: reduce)`, and mobile `#bookLibrarySource`
`min-height: 10rem` in `src/styles.css`; added Books focus-restore fallbacks in `src/app/dialogs.js`; added
contextual `aria-label`s to repeated row/card action buttons in `src/app/book-versions-ui.js` and
`src/app/book-corkboard-ui.js` (`D-054`). Expanded `test/structure.test.js` and `test/store-browser.js` (`67/67`).

**Verified:** `npm test` passed 312/312 (plus an expected `bookFindCaseBtn` `aria-label` mutation failure).
`npm run test:browser` passed 1/1 and 67/67 in Google Chrome `158.0.8127.88` (keyboard/focus trap & fallback,
accessible naming + CDP `Accessibility.getFullAXTree`, `prefers-reduced-motion`, `640x450` 200% zoom and `390x844`
reflow, and light/dark WCAG contrast). `CARGO_NET_OFFLINE=true npm run tauri:test` passed 22/22.
`python3 tools/check_docs.py` and `git diff --check` passed. Manual AT checks (Orca/AT-SPI2, physical keyboard
walkthrough, 200% OS zoom, forced-colors, IME + AT) were not run and are recorded separately in `docs/TESTING.md`.

### Session 41: 2026-11-29: complete Linux Tauri v2 packaging and native allow-list checks (P5-02)

**Changed:** Updated `src-tauri/build.rs` to remove stale `src-tauri/dist/` before staging, configured Linux
`["deb", "rpm", "appimage"]` bundle metadata (`Productivity` category, licence, descriptions, `desktopTemplate`) in
`src-tauri/tauri.conf.json`, narrowed `src-tauri/capabilities/default.json` to `core:event:allow-listen` and
`core:event:allow-unlisten` on the local `main` window, added `tauri:bundle` in `package.json`, and shared
`validate_write_payload` / `validate_archive_payload` with path-free `save_book_file` returns in `src-tauri/src/main.rs`
(`D-053`). Expanded `src-tauri/src/main.rs` (`22` tests including `RuntimeAuthority`, strict CSP, embedded assets,
and command allow-lists) and `test/structure.test.js` (exact 15-command handler list and zero `__TAURI__` across
`src/`).

**Verified:** `CARGO_NET_OFFLINE=true npm run tauri:test` passed 22/22 (plus an expected `core:event:allow-emit` ACL
mutation failure). `CARGO_NET_OFFLINE=true cargo tauri build --bundles deb -- --offline` produced
`Plainchant Prose_0.1.0_amd64.deb` (`5.24 MiB`), and `desktop-file-validate` passed on the packaged `.desktop` entry
(`.rpm` and `.AppImage` not built because `rpmbuild` and `appimagetool` are absent). `npm test` passed 311/311,
`npm run test:browser` passed 1/1 and 62/62, `python3 tools/check_docs.py` and `git diff --check` passed.

### Session 40: 2026-11-28: complete installable offline PWA and Chromium offline/migration suite (P5-01)

**Changed:** Added `"id": "./app.html"`, `"scope": "./"`, and `"start_url": "./app.html"` in
`manifest.webmanifest`, bumped `sw.js` to `plainchant-prose-v14` with atomic failed-install cleanup for brand-new
caches, `5xx` cache fallback, and `APP_FILES` URL confinement, and updated `src/app/offline.js` with
`updateViaCache: 'none'`, `online` update checks, and non-disruptive `controllerchange` tracking (`D-052`). Expanded
`test/structure.test.js` and `test/store-browser.js` with live Chromium manifest, icon, sibling-safe cache migration,
failed-update rollback, `v14`-to-`v99` upgrade, network-first revalidation, `503` fallback, full offline Books
workflow, and CDP zero-external-host assertions.

**Verified:** `npm test` passed 311/311 (plus an expected brand-new cache cleanup mutation failure).
`npm run test:browser` passed 1/1 and 62/62 in Google Chrome `158.0.8127.88` with `--disable-extensions`.
`CARGO_NET_OFFLINE=true npm run tauri:test` passed 18/18. `python3 tools/check_docs.py` and `git diff --check`
passed. EPUBCheck and Ace were unavailable in default run.

### Session 39: 2026-11-28: implement .docx manuscript export and close Gate 4 (P4-06)

**Changed:** Added pure `src/docx-export.js` (`OOXML_SCOPE`, `fileName`, `buildFiles`, `build`) using `Prose`,
`XmlAst`, and `Zip` with no new dependencies, wired `#bookExportDocxBtn` in `src/app/book-export-ui.js` and
`app.html`, and bumped `sw.js` to `plainchant-prose-v13` (`D-051`). Closed **Gate 4** across `P4-01`–`P4-06`.

**Verified:** `npm test` passed 309/309 (including `test/docx-export.test.js` hostile `Docx.read` self-parse,
LibreOffice `26.8.3.1` txt/docx oracle conversion, and an expected XML-escaping mutation failure).
`npm run test:browser` passed 1/1 and 57/57 (including `verifyBookDocxExport`).
`CARGO_NET_OFFLINE=true npm run tauri:test` passed 18/18. `python3 tools/check_docs.py` and `git diff --check`
passed. EPUBCheck and Ace were unavailable in default run.

### Session 38: 2026-11-28: implement combined Markdown manuscript export (P4-05)

**Changed:** Added pure `src/markdown-export.js` (`DEFAULT_OPTIONS`, `fileName`, `build`) and
`src/app/book-export-ui.js` (`#bookExportBtn`, `#book-export-modal` in `app.html`, `sw.js` `plainchant-prose-v12`).
Exports one combined `.md` manuscript with YAML front matter, part headings, ordered chapters, and sequentially
renumbered footnotes, stripping notes, synopses, and boneyards unless explicitly checked, and leaving the working
copy and book folder unchanged (`D-050`).

**Verified:** `npm test` passed 305/305 (including `test/markdown-export.test.js` and an expected default-notes
mutation failure). `npm run test:browser` passed 1/1 and 56/56 (including `verifyBookMarkdownExport`).
`CARGO_NET_OFFLINE=true npm run tauri:test` passed 18/18. `python3 tools/check_docs.py` and `git diff --check`
passed. EPUBCheck and Ace were unavailable in default run.

### Session 37: 2026-11-28: implement prose narration estimates (P4-04)

**Changed:** Added pure `src/narration.js` (`DEFAULT_WPM = 150`, `MIN_WPM = 80`, `MAX_WPM = 400`, `normalizeWpm`,
`estimateSeconds`, `formatDuration`, `estimateChapter`, `estimateBook`) computing durations from printable words.
Persisted `narrationWpm` in `src/app/settings.js`, added `#bookCountNarration` and `#bookNarrationSection` in
`app.html` and `src/app/book-stats-ui.js`, and bumped `sw.js` to `plainchant-prose-v11` (`D-049`).

**Verified:** `npm test` passed 301/301 (including `test/narration.test.js` and an expected reading-rate mutation
failure). `npm run test:browser` passed 1/1 and 55/55 (including `verifyBookNarration` reload persistence and unchanged
source bytes). `CARGO_NET_OFFLINE=true npm run tauri:test` passed 18/18. `python3 tools/check_docs.py` and
`git diff --check` passed. EPUBCheck and Ace were unavailable in default run.
