# Session handoff

Read this first when resuming work. Rewrite Current state when the repository changes materially or work pauses. The
session log is append-only; permanent rules live in the linked owner documents.

Protocol: [AGENTS.md](../AGENTS.md). Plan: [ROADMAP.md](../ROADMAP.md). Architecture:
[ARCHITECTURE.md](ARCHITECTURE.md). Decisions: [DECISIONS.md](DECISIONS.md). Tests: [TESTING.md](TESTING.md).
Security: [SECURITY.md](SECURITY.md). Changes: [CHANGELOG.md](CHANGELOG.md). History: [archive/](archive/README.md).

## Current state

_Last updated: 2026-11-28, session 28, on `master` tracking `origin/master`. P1-07 is complete at `0bd72be`.
P2-01, P2-02, and P2-03 are complete. P2-04 is next._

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

**Verified** (2026-11-15; Node 22.23.5, Python 3.14.10, Google Chrome 157.0.8103.78, current Rust toolchain)

| Suite | Result |
| --- | --- |
| `npm test` | **257/257 passed**; native-boundary structure, sync, and transfer rules passed, LibreOffice ran, EPUBCheck and Ace reported `not run` with reasons |
| Fingerprint-preflight mutation | **Expected failure** when the final exact disk fingerprint check was removed; implementation restored |
| Native-preflight mutation | **Expected failure** when Rust's exact expected-fingerprint refusal was disabled; implementation restored |
| Recovery-finalization mutation | **Expected failure** when sync skipped native recovery finalization; implementation restored |
| `npm run test:browser` | **1/1 starter and 32/32 storage, persistence, sync, and transfer passed** in a disposable Chrome profile and origins under the exact CSP |
| `npm run tauri:test` | **16 passed, 0 failed** on temporary Linux folders |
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
- EPUBCheck and Ace were not run because their optional tools are absent. No Prose output has run through Scribe.
- The Linux release smoke opened the native chooser. Packaged watcher delivery, disk-full injection, manual
  accessibility, and reading-system behaviour remain unverified.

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

1. The maintainer enables GitHub private vulnerability reporting and confirms it before `P5-07`.
2. Start P2-04 with the corkboard from scene synopses, sharing the `BookChange` transaction and binder announcements.

## Open questions for maintainers

- Q-008 is answered in D-033. D-037 records the maintainer's after-restart recovery checks.

## Session log

Earlier completed sessions are in [the November 2026 archive](archive/SESSION_LOG_2026_11.md).

### Session 28: 2026-11-28: build the Books binder and undoable structural moves (P2-03)

**Changed:** Added pure `src/book-change.js` for binder derivation, part/chapter index-splice reordering, within- and
cross-chapter scene range moves, and exact inversion (`D-040`). Added `ProsePersistence.applyChange` to commit
structural moves as one prepared, applied, and finalized multi-file IndexedDB intent. Added `src/app/book-binder-ui.js`
and `#bookBinder` in `app.html` (with `sw.js` updated to `plainchant-prose-v3`), supporting click, `Alt+ArrowUp` /
`Alt+ArrowDown`, and `Ctrl/Cmd+Z` / `Ctrl/Cmd+Y` undo/redo with live-region announcements.

**Verified:** `npm test` passed 273/273 (including `test/book-change.test.js` and an expected stale-before mutation
failure). `npm run test:browser` passed 1/1 compatibility and 48/48 storage and app checks in Google Chrome
158.0.8127.88. `CARGO_NET_OFFLINE=true npm run tauri:test` passed 18/18. `python3 tools/check_docs.py` and
`git diff --check` passed. EPUBCheck and Ace were unavailable.

### Session 27: 2026-11-28: finish P2-01 chapter editing and folder recovery

**Changed:** The chapter editor adds exact undoable note, boneyard, and scene-break shortcuts (D-038). Desktop
recovery verifies a saved baseline and journal before restoring files after restart, or finishes an agreeing sync
after saving its checkpoint (D-037). Relink review accepts a folder deletion with an index check and prior version,
and can save the reviewed working copy as a separate ZIP (D-039).

**Verified:** `npm test` passed 266/266. Chromium 158.0.8127.88 passed 1/1 compatibility and 47/47 storage and app
checks. `CARGO_NET_OFFLINE=true npm run tauri:test` passed 18/18 against temporary folders. The release build,
documentation checker, and diff whitespace check passed. The release app opened the starter chapter, acquired its
editor lock, rendered Reading preview, and opened the chooser in a private virtual KWin session. Picker selection
did not complete there. EPUBCheck and Ace were unavailable.

### Session 26: 2026-11-28: establish the first desktop sync baseline

**Changed:** Set up sync uses the comparison dialog to verify identical managed file contents with allowance for
newline differences. Confirming locks the editor, verifies the exact reviewed fingerprints, and stores the folder
fingerprints in an IndexedDB transaction with revision, recovery, and empty-baseline guards (D-036).

**Verified:** `npm test` passed 265/265. Chromium 158.0.8127.88 passed 1/1 compatibility and 45/45 storage and app
checks with a mocked Tauri bridge for folder actions. `CARGO_NET_OFFLINE=true npm run tauri:test` passed 16/16.
Documentation and diff checks passed. A disposable copy without the empty-baseline guard failed the established
baseline regression. EPUBCheck and Ace were unavailable. The packaged Tauri workflow remains unverified.

### Session 25: 2026-11-28: review and apply desktop relink choices

**Changed:** Review relink compares the saved baseline, saved revision, and folder scan. The writer approves the
baseline and resolves each difference before applying. The sync coordinator holds the editor lock, checks exact
fingerprints and recovery, preserves prior versions for folder loads, and verifies the final state before journaling
is finalized. Possible renames, aliases, and incompatible native representations keep the review paused (D-035).

**Verified:** `npm test` passed 265/265. Chromium 158.0.8127.88 passed 1/1 compatibility and 44/44 storage and app
checks with a mocked Tauri bridge. `CARGO_NET_OFFLINE=true npm run tauri:test` passed 16/16. Documentation and diff
checks passed. Removing the complete preflight scan comparison in a disposable copy triggered the late unrelated
file regression. EPUBCheck and Ace were unavailable. The packaged Tauri workflow remains unverified.

### Session 24: 2026-11-28: add live chapter reading preview

**Changed:** P2-02 adds Reading preview in Books. It follows saved chapter selection or live source edits, patches
changed blocks, follows the workspace theme, and hides in focus mode. The preview asset is in the new offline
cache version. A narrow browser check caught stale colour-hint geometry and the editor now bounds that layer.
The maintainer resolved Q-008 with explicit review and per-file choices before writes (D-033).

**Verified:** `npm test` passed 264/264. Chromium 158.0.8127.88 passed the compatibility check 1/1 and storage and
manuscript checks 43/43, including responsive preview and a fresh offline page. `CARGO_NET_OFFLINE=true npm run tauri:test`
passed 16/16. The documentation checker and diff whitespace check passed. EPUBCheck and Ace were unavailable.
Packaged Tauri and manual assistive technology testing remain outside this check.

### Session 23: 2026-11-28: compare the saved working copy and desktop folder

**Changed:** Compare copies reports matches, newline-only changes, content changes, paths present on one side, and
filename collisions. It uses a saved revision and a fresh scan, keeps recovery or unsaved-edit warnings visible,
and leaves both copies and the baseline unchanged (D-032).

**Verified:** `npm test` passed 264/264. Chromium 158.0.8127.88 passed the compatibility check 1/1 and storage and
manuscript checks 41/41. The comparison UI uses a mocked Tauri bridge. `CARGO_NET_OFFLINE=true npm run tauri:test`
passed 16/16 against temporary folders. Treating newline-only changes as content changes in a temporary copy made
the browser comparison regression fail. EPUBCheck and Ace were unavailable. The packaged chooser and Web Crypto in
the packaged app context remain unverified.

### Session 22: 2026-11-28: link and inspect desktop book folders

**Changed:** Books uses the Tauri chooser for Link and Relink, checks a selected folder and shows pending recovery,
and can release its live access. The metadata transaction retains any saved synchronization baseline (D-031).

**Verified:** `npm test` passed 263/263. Chromium 158.0.8127.88 passed the compatibility check 1/1 and storage and
manuscript checks 40/40. The folder UI scenario uses a mocked Tauri bridge. `CARGO_NET_OFFLINE=true npm run tauri:test`
passed 16/16 against temporary folders. Overwriting the baseline in a temporary copy made the relink regression
fail. EPUBCheck and Ace were unavailable. The packaged chooser, its event delivery, and real app folder interaction
remain unverified.

### Session 21: 2026-11-28: colour recognized Prose marks in the chapter editor

**Changed:** The Books editor derives delimiter colours from the Prose parser. The layer matches the original
textarea text and follows its wraps and scrolling. A failed geometry check restores native text and shows a separate
reason. Colour hints can be switched off or retried (D-030).

**Verified:** `npm test` passed 263/263. Chromium passed the compatibility check 1/1 and storage and manuscript
checks 39/39 in Chrome 158.0.8127.88. Tested short desktop and scrolling narrow layouts, the induced mismatch
fallback, manual toggle, and retry. Removing the geometry fallback in a temporary copy made the mismatch test fail.
EPUBCheck and Ace were unavailable. Packaged Tauri layout and assistive technology remain outside this check.

### Session 20: 2026-11-28: add focus mode to the chapter editor

**Changed:** Focus mode hides the Books header and navigation while the chapter editor keeps its selection, undo
history, and autosave. The toggle and Escape restore navigation, and Done editing resets the layout (D-029).

**Verified:** `npm test` passed 262/262. Chromium passed the compatibility check 1/1 and storage and manuscript
checks 38/38 in Chrome 158.0.8127.88, including focus mode at desktop and phone widths, selection preservation,
Escape, Done editing, and autosave while focused. Suppressing the layout change in a temporary copy made the focus
test fail. EPUBCheck and Ace were unavailable. The packaged Tauri window and assistive technology remain outside
this check.

**Next:** Continue P2-01 with Prose colour hints and their visible layout fallback, or native folder relink and
recovery controls.

### Session 19: 2026-11-28: make Books the main writing workspace

**Changed:** Replaced the Books dialog with a responsive main workspace. Header and background clicks leave chapter
editing in place. The legacy library remains an explicit entry, and opening a legacy project saves and releases the
current book first. `P5-08` tracks retirement of the legacy runtime with a recovery or export path (D-028).

**Verified:** `npm test` passed 262/262. Chromium passed the compatibility check 1/1 and storage and manuscript
checks 37/37. Inspected the sample editor at 1366 × 915 and 390 × 844. A temporary header-click fallback triggered
the workspace regression test. EPUBCheck and Ace were unavailable. The packaged Tauri window and assistive technology
remain outside this check.
