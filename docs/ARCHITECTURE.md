# Architecture

This document maps the planned Plainchant Prose system. Paths and interfaces marked "planned" do not yet constitute
the target implementation, even where an inherited Scribe path has the same name. Why the system takes this shape
lives in [DECISIONS.md](DECISIONS.md); implementation order lives in
[ROADMAP.md](../ROADMAP.md).

## The shape, in one paragraph

The browser loads `app.html` and ordered classic scripts. A writer opens an IndexedDB working copy or links a Tauri
folder containing `book.txt` and `.md` chapters. Pure modules parse source into ranged metadata, parts, chapters,
scenes, printable blocks, and diagnostics. The app uses that one parse for the editor hints, binder, corkboard,
preview, search, statistics, and EPUB handoff. User edits splice source ranges and save to IndexedDB; folder sync writes
only files whose last-synced fingerprint still matches disk. Send to Scribe derives a new EPUB 3.3 and records the sent
revision. Nothing leaves the device, and no network resource is required.

## Target code map

| Area | Planned location | Entry point | Talks to |
| --- | --- | --- | --- |
| Source parser and renderer | `src/prose.js` | `Prose.parse`, `Prose.toHTML` | Pure text only |
| Book index and range edits | `src/book-index.js`, `src/splice.js` | `BookIndex.read`, `Splice.apply` | Pure text only |
| Book transactions | `src/book-change.js` | `BookChange.plan`, `BookChange.apply` | Parser and splice modules |
| Search, counts, outline, compare, narration | `src/finding.js`, `src/stats.js`, `outline.js`, `compare.js`, `narration.js` | `Finding`, `Stats`, one pure API per module | Parsed books or source maps |
| Folder conflict rules | `src/filesync.js`, `src/app/book-sync.js` | `FileSync.plan`, `ProseBookSync.create` | Canonical text, Web Crypto fingerprints, IndexedDB, abstract native adapter |
| Native book folders | `src/app/tauri-book-folder.js`, `src-tauri/src/native_books.rs` | `ProseNativeFolders.select`, narrow Tauri commands | Dialog authority, Linux-confined managed files, recovery journal, native watcher |
| Browser book transfer | `src/book-archive.js` | `BookArchive.build`, `BookArchive.read` | Bounded explicit ZIP packages |
| Book library and chapter editor | `src/app/book-library-ui.js`, `src/app/book-editor-ui.js`, `src/app/book-binder-ui.js`, `src/app/book-corkboard-ui.js`, `src/app/book-find-ui.js` | File → Books | Archive import, `BookIndex.read`, `BookChange`, Web Locks, exact chapter splices, and `ProsePersistence` |
| EPUB handoff | `src/prose-xhtml.js`, `src/epub-handoff.js`, `src/app/book-handoff-ui.js`, copied archive modules | `ProseXhtml.chapterToXhtml`, `EpubHandoff.build` | Parsed book, source files, and IndexedDB `handoffs` |
| IndexedDB rules and adapter | `src/store-schema.js`, `src/book-recovery.js`, `src/store.js`, `src/app/book-persistence.js` | `StoreSchema`, `BookRecovery`, `Store`, `ProsePersistence` | IndexedDB and emergency storage |
| Browser application | `src/app/*.js` | `main.js` on `DOMContentLoaded` | All pure modules and browser APIs |
| Offline install | `sw.js`, `manifest.webmanifest`, `src/app/offline.js` | service-worker event handlers | Cache API |
| Desktop shell | `src-tauri/` | narrow Rust commands | Native dialogs and selected folders |
| Tests | `test/` | `test/run.js`, browser and Rust runners | Fixtures and optional oracles |

Names are provisional until the corresponding roadmap item creates or adapts the file. The current `src/`, `test/`,
and `src-tauri/` trees are the trimmed Scribe-derived foundation recorded in the lineage archive; they do not implement
this target map yet. New files update this map in the same change.

## Source contracts

The complete normative grammar, malformed-input recovery, diagnostic policy, and UTF-16 range convention live in
[SOURCE_FORMAT.md](SOURCE_FORMAT.md). The summary below defines the component boundary; it does not replace that
grammar.

### Book folder

`book.txt` is the only ordered index. Its initial contract is:

```text
Title: The Salt Road
Author: A. Writer
Language: en

Part: One
01-harbour.md
02-the-letter.md
Part: Two
03-crossing.md
```

- Metadata consists of `Key: value` lines before the ordered section. `Title`, `Author`, and `Language` are required;
  `Publish Date`, `Publisher`, and `Series` are optional. Duplicate or unknown keys stay unresolved until the user
  selects, rejects, or converts them to generalized `Custom: Name = value` metadata.
- A `Part: value` line labels the ordered chapters that follow until another part.
- A chapter entry is a relative `.md` path confined to the book folder. Absolute paths, traversal, control characters,
  and case or Unicode normalization collisions are refused.
- Index edits preserve unknown lines and original newline style. The writer resolves missing files, duplicate entries,
  and unlisted `.md` files; the app never guesses an order.

### Chapter source

- The first `# Title` is the chapter title. `##` through `######` are printable section headings at their standard
  Markdown levels (D-010).
- `* * *` alone is a printable scene break. An immediately associated `= Synopsis` is non-printing scene metadata.
- `[[note]]`, including multiline content, is a non-printing author note.
- `/* ... */`, including multiline content, is a non-printing boneyard.
- `*italic*`, `**bold**`, and `> quote` are printable Markdown-core constructs.
- `[^label]` and `[^label]: definition` form printable notes after validation.
- Unknown syntax remains visible source. Rendered writer text is escaped; raw HTML is never executed.

### Research files

An optional `research/` directory contains ordinary supporting files (D-011). It is outside manuscript order and is
ignored by parsing, binder construction, manuscript search, counts, preview, and export. Folder backup still carries
it as part of the writer-owned book folder. Prose does not interpret citations from it in v0.1.

The parser returns source ranges and diagnostics. It does not mutate text or touch environment APIs.

`P1-02` implements `src/prose.js` as a UMD pure module:

- `Prose.parse(files, options)` reads an in-memory `book.txt` plus chapter map and returns one deeply immutable book;
- `Prose.parseChapter(source, path, options)` returns an isolated immutable chapter for editor work; and
- `Prose.toHTML(chapter)` renders recognized printable nodes, contextually escapes all writer text, omits recognized
  notes and boneyards, and leaves ambiguous footnote references literal.

`Prose.hintRanges(source, chapter)` derives delimiter ranges from parsed chapter nodes for the editor's colour hints.

Both parse entry points return UTF-16 ranges, diagnostics, the observed newline style, and `exportBlocking`. The
default per-file parser cap is 5,242,880 UTF-16 code units; callers may supply a lower tested cap at a trust boundary.
No parser result is serialized over source.

The first `P2-01` editor slice uses `Prose.planEmphasis` to return one range edit for selected text in a chapter
title, section heading, paragraph, or quote (D-024). `src/app/format-ui.js` applies the edit through the textarea's
shared undo path in the retained shell. The planner verifies the exact emphasis span against the chapter grammar.

`P1-03` implements `src/book-index.js` as the sole `book.txt` grammar reader and `src/splice.js` as the strict range
primitive. `Prose.parseBook` consumes `BookIndex.read` and adds folder-level missing, unreadable, and unlisted-file
diagnostics. `BookIndex.reorder(source, index, orderedIds)` accepts one complete permutation of range identities and
returns either one explicit order-span edit or a structured refusal. `Splice.apply(source, edits)` rejects invalid,
overlapping, or same-start ranges before applying replacements from the end of the string. `Splice.fromTextarea`
maps a range in the browser's LF-normalized textarea value back to the original UTF-16 source. The range can be
applied without normalizing line endings outside the edit. Neither module mutates source or touches an environment API.

## Interfaces and data flow

```text
folder or IndexedDB files
    -> boundary validation
    -> Prose.parse via BookIndex.read
    -> one ranged derived book
       -> editor hints / binder / corkboard / preview / search / counts
       -> range edit or multi-file BookChange
          -> IndexedDB transaction + emergency intent
          -> fingerprint-checked folder synchronization
       -> EpubHandoff.build -> EPUBCheck evidence -> Scribe import evidence
```

| Interface | Producer | Consumer | Contract / compatibility |
| --- | --- | --- | --- |
| `book.txt` and `.md` text | Writer, import, folder sync | Parser and book-index reader | UTF-8 on disk; original newline style preserved during local splices |
| Parsed book | Pure parser | UI and domain modules | Immutable derived data with exact half-open source ranges and diagnostics |
| `BookChange` | Binder, corkboard, editor, replace, restore | Persistence and folder sync | Ordered file patches with before fingerprints; all apply or recover as one intent |
| IndexedDB book record | Persistence adapter | App startup, restore, versions | Versioned schema; schema contract is accepted only with migration and recovery tests |
| Folder snapshot | Tauri bridge | `FileSync.plan` | Relative paths, kinds, exact SHA-256, and canonical SHA-256; times and watch events are hints only |
| EPUB bytes | `EpubHandoff.build` | Download, native save, Scribe | EPUB 3.3; exact compatibility commit and validator version recorded |
| Native command | App scripts | Tauri Rust shell | Dialog-granted root, confined relative path, operation-specific size limits |

### IndexedDB working-copy schema

`P1-04` adopts version 3 of `plainchant_prose`. `src/store-schema.js` owns pure record validation, limits, exact
file comparison, and error classification. `src/store.js` owns schema installation and IndexedDB transactions.
`P1-05` adds pure emergency and retention rules in `src/book-recovery.js` and a callable multi-file browser session in
`src/app/book-persistence.js`. In `P2-01` the Books chapter editor uses this session. The inherited project editor
continues to use the compatibility adapter.

| Store | Key | Purpose |
| --- | --- | --- |
| `books` | `id` | Title, monotonic revision, timestamps, and optional soft-deletion time |
| `bookFiles` | `[bookId, path]` | Separate `book.txt`, chapter, and research payloads |
| `bookUi` | `bookId` | Recoverable per-book UI state |
| `bookVersions` | `id` | Version headers tied to one book revision |
| `bookVersionFiles` | `[versionId, path]` | Immutable file images created or removed with their version header |
| `bookIntents` | `id` | Prepared or applied multi-file before and after images |
| `targets` | `bookId` | IndexedDB-only optional book/chapter targets and bounded daily history (`P4-02`) |
| `folderLinks` | `bookId` | Display metadata and content fingerprints, never a path or permission grant |
| `handoffs` | `id` | Handoff history reserved for `P3-06` |
| `meta` | `key` | Namespaced schema and compatibility markers |

The inherited version-2 `scripts`, `versions`, `files`, and `assets` stores remain byte-preserved so the retained shell
can start and a recovery export can inspect old data. They are not interpreted as Prose books. New book writes require
the expected revision and acquire the IndexedDB write lock before reading it; one of two racing tabs wins, and the
other receives `book-revision-conflict`. Versions and their files share one transaction. An intent can move from
`prepared` to `applied`, then be finalized or rolled back only while its recorded revision and file images still match.
An unresolved intent remains a startup warning.

Schema inspection never deletes or repairs data. Invalid records, missing or unknown stores, and orphan references
return `recovery-required` and make the connection read-only. A database with a higher version returns
`newer-schema`; blocked upgrades, quota exhaustion, transaction aborts, and closed connections remain separate
failures. Text files are limited to 5,242,880 UTF-16 code units, binary research files to 67,108,864 bytes, each book
to 10,000 files and 268,435,456 stored bytes. A binary research record carries a content fingerprint so recovery
comparisons do not equate unrelated same-sized blobs.

### Autosave, recovery, and deletion

`ProsePersistence` keeps editor-pending state separate from the later folder-sync dirty state. Text changes update a
versioned per-book localStorage record after 250 milliseconds of idle time and synchronously on manual save,
visibility loss, and page hide. The record names its IndexedDB base revision and carries exact text after-images plus
explicit removal paths. Binary research skips localStorage and starts an IndexedDB commit immediately. All dirty
files observed by one save enter one `applyBookChange` transaction after a 1,500-millisecond autosave delay.
Generation tokens keep a completed transaction from clearing edits typed while it was in flight.

Startup applies an emergency record only when its base revision still matches. An exact durable after-image clears a
stale record. A changed revision, pending multi-file intent, deleted book, missing book, invalid record, or recovery
database keeps the record and enters a named recovery state. No rule chooses a conflict winner. BroadcastChannel
messages contain only a book identifier and revision; IndexedDB remains the source for another tab's content.

The chapter editor acquires one origin-scoped Web Lock per book ID (D-026) before opening the writable session.
Readers use saved snapshots. A session with an unresolved intent or recovery conflict keeps the chapter read-only.
Done editing and navigation away from the book flush to IndexedDB before releasing ownership. Application contexts without Web Locks
can open saved source for reading.

The chapter textarea projects raw source to LF for display. Input is reduced to an edit anchored to the browser
selection or caret and translated with `Splice.fromTextarea`. Newly inserted line breaks use the first LF or CRLF
style in the chapter, with LF for new text without either. The editor checks that the resulting source projects to
the browser's edited text before saving. Undo and redo use exact inverse ranges for the current chapter.

An empty text file is valid content. File deletion requires an explicit removal path, and the store refuses a
transition that removes the last durable chapter. Soft deletion writes `deletedAt` in a new revision. Thirty days is
the guaranteed restore period; reaching the boundary changes the retention status to a warning and does not erase
records. Restore is explicit. Delete forever requires the exact book identifier and removes the book's IndexedDB
records plus its emergency buffer. It never touches a linked disk folder.

### Folder synchronization and browser transfer

`P1-06` implements the environment-free three-way rules in `src/filesync.js` and the callable browser coordinator in
`src/app/book-sync.js`. A plan compares the last-synced snapshot, IndexedDB files, and a complete folder scan. Text has
an exact-byte SHA-256 and a canonical SHA-256; binary content uses its exact SHA-256 for both. Canonicalization changes
only newline encoding. Local writes preserve the disk file's first observed newline style, and new text uses LF.

A plan may write a local-only change, version and load a disk-only change, or advance fingerprints for canonical
equality. Additions, deletions, simultaneous changes, case or Unicode aliases, and ambiguous rename evidence remain
user choices. Any unresolved choice pauses every disk mutation. Every write has an expected exact fingerprint and
rereads it immediately before replacement. The native command repeats that comparison under the selected-root
authority in `P1-07`. A failed or interrupted group leaves the prior last-synced snapshot in place so a full rescan can
derive remaining work without guessing.

The folder adapter carries an opaque process-session authority identifier. One live authority maps to one book. Its
path, dialog grant, and command capability never enter IndexedDB; `folderLinks` stores only display name, platform,
and at most 10,000 bounded fingerprints. A restart therefore requires explicit relinking.

The Chromium and PWA boundary is `src/book-archive.js`, an explicit ZIP import or export rather than linked directory
access (D-012). Packages contain exactly the book contract (`book.txt`, chapter `.md`, and `research/` descendants),
cap entries at 10,000, cap one entry at 64 MiB, cap expanded content at 256 MiB, and reject unsafe or colliding paths.
The Books workspace (`P2-01`) reads these packages through `BookArchive.read` and passes validated file records to
`Store.createBook` in one transaction. A fresh book ID keeps each import independent. The workspace loads the durable
snapshot for read-only inspection, orders recognized chapters through `BookIndex.read`, and displays manuscript text
through `textContent`. Edit chapter opens the writable working-copy session for Markdown chapters. The Books folder
controls use `src/app/book-folder-ui.js` and the existing Tauri bridge to select, check, and release access (D-031).
They surface scan warnings and keep live grants in memory. `Store.rememberFolderSelection` records display metadata
in a transaction that preserves any existing synchronization baseline. Compare copies (`P2-01`, D-032) passes the
fresh native descriptors and saved working-copy fingerprints to `FileSync.compareSnapshots`. It hashes stored
files in bounded batches, displays relative paths and results, and labels the saved revision. Comparison keeps
both sources and the baseline unchanged. Review relink (`P2-01`, D-033, D-035) reports how each copy differs from
the saved baseline. Applying requires explicit approval and a choice for every row. It takes the per-book editor
lock and consumes the in-memory review for that grant. It checks the exact saved revision, all three fingerprint
sets, and both recovery boundaries, then repeats the folder scan after preflight reads. Native writes retain the
normal newline and journal rules. Working-copy loads create a prior version. The coordinator verifies expected
final fingerprints before persisting the baseline and finalizing its journals. **Set up sync** uses the same
fresh-review check for canonically matching copies (D-036). It stores the exact and canonical folder fingerprints
in a transaction guarded by the reviewed revision, the intent count, and the empty baseline. Review relink can
accept a folder deletion after validating the projected index and versioning the working copy, or save that
revision as a separate ZIP through a native dialog (D-039).

Startup opens Books when there is no legacy project to resume or the saved project matches the exact inherited
demo (D-027). An empty books store creates the starter as a regular working copy with a fixed ID. Startup selects the
first available chapter in index order. Help can reopen the starter on demand.

Books is a top-level workspace (D-028). The active workspace controls which UI is visible. The legacy library is an
explicit entry to compatibility projects. Opening a project waits for a successful book save when an editor owns
the current working copy. Closing the legacy library or Help returns focus to Books without changing this route.

Focus mode changes only the Books workspace layout (D-029). The same textarea keeps its document, selection, undo
history, and autosave session while the header and navigation are hidden. The chapter controls and save status stay
visible. Escape or ending chapter editing restores the navigation.

Reading preview (`P2-02`, D-034) calls `Prose.parseChapter` and `Prose.toHTML` from
`src/app/book-preview-ui.js`. The selected chapter's live or saved text is the only source. Rendering is coalesced
per animation frame while visible and replaces only the changed span of top-level DOM blocks. Identical prefix
and suffix blocks keep their identity. Chapter changes reset preview scroll. The preview uses the workspace theme,
scoped endnote links, and an independently scrollable article. The Book index remains a source view.

`src/app/book-hints-ui.js` mirrors the exact LF-projected textarea using text nodes and coloured delimiter spans
(D-030). It checks width and wrapped height before making the textarea glyphs transparent, measures short text with
a zero-height textarea, and synchronizes scrolling. The plain textarea remains visible while hints recalculate and
after a failed check. The failure message has its own status region. Hints never enter the working copy.

Chapter typing shortcuts (D-038) use parser-checked note, boneyard, and scene-break plans and the same exact
source splice, persistence, and undo path as emphasis.

The Books binder (`P2-03`, D-040) calls `BookChange.binder` to list `book.txt`, ordered parts, chapters, parsed scenes,
and unlisted `.md` files. Reordering parts or chapters delegates to `BookIndex.reorder`; moving scenes within or across
chapters uses exact source-range splices in `BookChange.planSceneMove` and `BookChange.planSceneStep`, preserving
untouched scenes, synopses, and line endings. `ProsePersistence.applyChange` commits every structural move as one
recoverable multi-file IndexedDB intent (`prepareIntent`, `applyIntent`, `resolveIntent('finalize')`), and
`BookChange.invert` provides exact byte-for-byte undo and redo.

Corkboard (`P2-04`, D-041) in `src/app/book-corkboard-ui.js` renders scene cards from `BookChange.binder` with
explicit `No synopsis` placeholders, bounded printable excerpts, drag-and-drop, and `Alt+Arrow` keyboard reordering
that share the binder's transaction, undo history, and status announcements.

Find and replace (`P2-05`, D-042) in `src/app/book-find-ui.js` calls `BookChange.findInBook` across ordered chapters,
previews inline deletions and insertions, derives reading-preview highlights in `src/app/book-preview-ui.js`, and
commits range-checked replacements through `BookChange.planReplace` and `ProsePersistence.applyChange`.

Send to Scribe (`P3-02`–`P3-06`, D-045) in `src/app/book-handoff-ui.js` builds an EPUB 3.3 package via
`EpubHandoff.build` (with Scribe-compatible `OEBPS/text/notes.xhtml` endnotes from `ProseXhtml.notesDocument`), checks
the export gate, records the SHA-256 source fingerprint and Scribe compatibility commit in IndexedDB `handoffs`, and
marks later manuscript edits stale without merging Scribe edits back.

Word counts (`P4-01`, D-046) and targets/daily history (`P4-02`, D-047) in `src/app/book-stats-ui.js` call
`Stats.countBook`, `Stats.countChapter`, `Stats.countSelection`, `Stats.normalizeTargetRecord`, `Stats.updateTargets`,
`Stats.recordDailyProgress`, and `Stats.summarizeTargets` (`src/stats.js`) to display book, active chapter, active
scene, and selection printable word counts, optional targets, and daily streaks without modifying source or counting
private marks. Target load and save errors are isolated inside `book-stats-ui.js` so statistics failures never block
opening or editing the manuscript. Narration estimates (`P4-04`, D-049) in `src/narration.js` convert printable book,
chapter, and scene word counts into durations using the persisted `narrationWpm` setting (default `150` WPM, range
`80`–`400`) and never modify source files.

Combined Markdown export (`P4-05`, D-050) in `src/markdown-export.js` and `src/app/book-export-ui.js` produces one
downloadable `.md` manuscript with YAML front matter, part headings, ordered chapters, and sequentially renumbered
footnotes, omitting notes, synopses, and boneyards unless explicitly checked in `#book-export-modal`, and leaving the
working copy and book folder untouched. Word `.docx` export (`P4-06`, D-051) in `src/docx-export.js` and
`#bookExportDocxBtn` (`src/app/book-export-ui.js`) packs a minimal OOXML manuscript (`docProps/core.xml`,
`word/styles.xml`, `word/document.xml`, and optional `word/footnotes.xml`) through `Zip` without modifying source
files or adding dependencies.

Book versions (`P4-03`, D-048) in `src/book-versions.js` and `src/app/book-versions-ui.js` store manual, automatic
(10-minute interval, tiered retention up to 100 unnamed versions), and pre-restore safety snapshots in `bookVersions`
and `bookVersionFiles`. Scene-aware comparison (`compareBooks`, `compareChapterScenes`) detects unchanged, moved,
modified, added, and removed scenes across chapters, and restore previews every affected file, checks linked-folder
disk state so newer disk changes cannot be overwritten, creates a safety snapshot of the replaced state, and commits
all changed files through one `bookIntents` transaction.

### Native book-folder authority

`P1-07` replaces the inherited renderer-path project commands and loopback asset server with one selected-root
registry. `select_book_folder(bookId)` opens the native dialog and returns an opaque authority identifier, display
name, and platform label. Rust alone retains the canonical root, root descriptor, and owning book identifier. A
restart or released authority requires another dialog. One canonical root has one live book owner.

The managed set is `book.txt`, root chapter `.md` files, and ordinary `research/` descendants. Root entries outside
that set produce relative warnings. Managed symlinks, traversal, absolute paths, malformed components, and case or NFC
aliases block access. Linux opens resolve beneath the retained root descriptor with `openat2` and no-symlink flags;
unsupported kernels fail closed. A scan returns no contents, only relative path, kind, size, exact SHA-256, and
canonical SHA-256. Text is fetched separately for a selected load; binary research crosses the command boundary as
bounded base64.

Native writes repeat the expected exact fingerprint. Replacement exchanges the live entry with a same-directory
temporary file and verifies the exact bytes actually displaced; deletion quarantines and verifies likewise. A
mismatch restores those displaced bytes. Each create, replacement, deletion, or move first places a journal and prior
bytes in `.plainchant-prose-recovery/`.
`ProseBookSync` finalizes operation identifiers only after its final complete scan and folder-link transaction. A
failure retains the journal. Review recovery (D-037) uses a fresh grant to inventory bounded persistent journals,
checks saved-baseline before images and exact live files for restore, and checkpoints agreeing copies before
finishing. Rust rereads the reviewed set and repeats each path check before restoring or cleaning up. Watch events
contain only authority identifier and generation, coalesce at 250 milliseconds, and cause a full scan (D-008, D-023).

## Invariants

- **Book files are authoritative.** Enforced by parser range and splice-preservation tests (`P1-02`, `P1-03`; D-002,
  D-019).
- **A derived parse is never serialized over source.** Enforced by pure APIs accepting source plus explicit ranges;
  structure and mutation tests (`P1-02`, `P1-03`).
- **Every user-visible text edit preserves browser undo.** Enforced by the shared edit entry point and browser tests
  (`P2-01`).
- **Every persisted multi-file change is recoverable as one intent.** Enforced by IndexedDB transaction and injected
  interruption tests (`P1-04`, `P1-05`; D-007, D-021).
- **Empty editor state never removes the last durable chapter.** Enforced inside the IndexedDB transaction and by a
  real-browser refusal test (`P1-05`; D-021).
- **No disk file is overwritten after an external change.** Enforced by the pure three-way matrix, a Web Crypto
  late-change browser test, native integration tests, and a real-folder gate (`P1-06`, `P1-07`; D-022).
- **The parser and domain modules never touch the DOM, `window`, IndexedDB, Tauri, or Node-only APIs.** Enforced by Node
  tests and a planned import scan (`P0-05`).
- **Writer text enters HTML only through contextual escaping.** Enforced by hostile-input parser and export fixtures
  (`P1-02`, `P3-01`).
- **The static app loads nothing from another host.** Enforced by the structure test and offline browser test (`P0-05`,
  `P5-01`).
- **Native file access stays under a dialog-selected root.** Enforced by Rust traversal, symlink, alias, ownership,
  expected-fingerprint, and rollback tests (`P1-07`; D-008, D-023).
- **A handoff never changes the source book.** Enforced by before-and-after folder fingerprints (`P3-03`; D-005).
- **Missing external oracles report "not run."** Enforced by the harness control tests (`P0-05`; D-006).

## Boundaries

| Boundary | Comes in as | Checked by | Rule |
| --- | --- | --- | --- |
| Writer text | UTF-16 editor string or UTF-8 file bytes | Decoder, parser limits, contextual HTML escaping | Never becomes markup without conversion and escaping |
| Book index paths | Text lines | Path and collision validator | Relative `.md` paths inside the chosen root only |
| Folder contents | Names, metadata, bytes, watch events | Tauri shell limits and app conflict rules | No implicit delete, rename, order, or overwrite |
| IndexedDB | Versioned records from an earlier or interrupted run | Schema validator and recovery state machine | Unknown or corrupt state opens a recovery path, never a destructive reset |
| EPUB or DOCX output | Locally generated archive bytes | Byte-level tests and external oracle where available | Fixed entry limits and deterministic package rules |
| Scribe compatibility | Imported handoff fixture | Pinned Scribe commit and structural comparison | Compatibility claim names the tested commit |
| Network | No application input | CSP and structure test | Runtime assets and manuscript data never leave the device |

## Dependencies

The target frontend has no runtime package dependency (D-001). Copied Plainchant and Scribe modules become maintained
project code with recorded lineage, not package dependencies (D-016). The current foundation vendors Prism 1.30.0
and local font files with their licence notices.

| Dependency | Version policy | For | Boundary |
| --- | --- | --- | --- |
| Chromium browser APIs | Release-tested version recorded for each release | Static app, IndexedDB, service worker, explicit import and export | No persistent browser directory handles in v0.1 (D-012, D-013) |
| Node.js | 18 or newer (`package.json`) | Pure, structure, and browser-runner tests | Development only |
| Tauri | v2, lockfile-resolved | Desktop shell | Build and native runtime only |
| `sha2`, `getrandom`, `notify`, `rustix`, `unicode-normalization` | Exact direct versions in `Cargo.toml` | Native fingerprints, opaque identifiers, watching, Linux confinement, collision checks | Rust shell only; no frontend dependency |
| `tempfile` | Exact direct development version | Native temporary-folder tests | Development only |
| Python | 3.x standard library | `tools/check_docs.py` and static server | Development only |
| EPUBCheck | Exact observed version in each result | EPUB conformance oracle | Optional development and release tool |
| Plainchant Scribe | Exact commit in each result | Handoff compatibility oracle | Sibling application, never a runtime import |

Any new dependency requires maintainer approval and an accepted decision.

## State and caches

| What | Planned location | Written by | Reset or recovery | Committed? |
| --- | --- | --- | --- | --- |
| Authoritative manuscript | Selected book folder | Writer and conflict-checked sync | Writer backup and explicit restore | No |
| Working books and dirty files | IndexedDB `plainchant_prose`, schema v3 | Persistence adapter | Read-only recovery state; never silently reset | No |
| Versions and deleted books | IndexedDB | Store and versions modules | Retention rules and explicit action | No |
| Multi-file intent and emergency text | IndexedDB plus per-book localStorage buffer | Persistence adapter | Exact base-revision reconciliation at startup | No |
| Targets, streaks, handoff log | IndexedDB `plainchant-prose` | Stats and handoff modules | Explicit reset; portable backup is later work (`P6-05`) | No |
| Folder grants and fingerprints | IndexedDB metadata and Tauri process state | Folder adapter | Permission revocation, release, or restart | No |
| Pending native before images | Selected root `.plainchant-prose-recovery/` | Rust shell | Explicit finalize or exact rollback; no timed expiry | No |
| Offline application copy | Cache API | Service worker | Versioned cache activation | No |
| Test profiles and generated archives | Fresh temporary directories | Test runners | Deleted by runner | No, except named fixtures |

## Failure modes and observability

| Failure | User-visible behaviour | Detection | Recovery |
| --- | --- | --- | --- |
| IndexedDB unavailable or full | Editing stops before an unsafe promise; export or copy text remains available | Rejected transaction and quota classification | Free space, export, or retry; disk source stays unchanged |
| IndexedDB is corrupt, incomplete, or from newer code | Startup refuses writes and reports recovery or newer-schema state | Store topology and record validation | Preserve records for export; reopen with compatible code; never reset automatically |
| Another tab commits the expected revision first | Later write is refused without changing files | Revision check inside the serialized readwrite transaction | Reload the current book revision and reapply an explicit edit |
| Tab or process closes mid-edit | Recovery state identifies dirty files and pending intent | Emergency buffer and intent record | Apply the exact base revision, clear an already-durable image, or require an explicit conflict choice |
| Disk file changed elsewhere | Conflict names every changed file and shows both revisions | Fingerprint differs from last sync | Load disk, keep working copy as a new file, or compare; no automatic overwrite |
| Native operation stops before sync is durable | Recovery warning names the reserved relative directory | Journal remains after restart or failed final scan | Verify current exact bytes, then explicitly finalize or roll back |
| Tauri folder permission disappears | Linked status pauses with relink action | Native permission failure | Select the folder again; IndexedDB copy remains available |
| `book.txt` is invalid | Binder shows source-located problems; editing remains possible | Pure index diagnostics | Writer fixes explicit lines; no guessed order |
| Index source changes before reorder | Reorder produces no edit | Exact ordered-source comparison | Read the current source and request the order again |
| Unknown line lies inside reordered records | Reorder produces no edit and names the ambiguity | Ranged unknown-line model | Writer rejects, converts, or moves the unknown source explicitly |
| Parser sees malformed marks | Source remains editable; preview omits unsafe interpretation and shows diagnostics | Pure parser diagnostics | Writer closes or escapes the mark |
| Multi-file scene move is interrupted | Startup reports an incomplete operation | Intent state and before fingerprints | Complete or roll back from stored before images |
| Handoff fails validation | No success record; output is labelled invalid or withheld | Built-in checks and EPUBCheck | Fix source-located problem and rebuild |
| Scribe changes import behaviour | Compatibility suite fails against the new commit | Pinned cross-repository fixture | Keep the last supported claim or adapt in a reviewed change |
| Service-worker update is partial | Existing complete version continues | Atomic cache version and browser offline test | Retry update; never delete the active cache first |

Diagnostics may contain relative file names, line numbers, sizes, and internal error codes. Logs must not contain full
manuscript text, research notes, absolute personal paths, or recovered version contents.

## Claims vs. code

- The repository began from a byte-for-byte Scribe foundation at commit
  `e2b22186a481afb6b0180d0883ce21d393ae7352`; its complete copied-file manifest is in
  `docs/archive/plainchant-lineage.md`. P0-04 renamed its application and persistent identifiers to Prose. P0-05
  removed its publication, reader, device, cover, font, fixed-layout, store-checking, preview-server, EPUB association,
  and Scribe-help surfaces while retaining named foundation seams.
- Plainchant commit `173a2ff0660b1304be89d439efd217f24c749c4b` is the secondary writing-source reference;
  no Plainchant file has been copied.
- EPUBCheck and Scribe compatibility are planned evidence. No Prose EPUB has been generated or tested.
- The supported v0.1 environments are Linux Tauri and Chromium browser or PWA (D-013). No release evidence exists yet.
- The IndexedDB v3 schema and transaction adapter implement D-007 under P1-04. P1-05 implements a callable Prose
  autosave and recovery session, while the retained generic UI has not adopted it. P1-07 implements the accepted
  D-008 Linux native boundary and D-023 recovery lifecycle; the retained generic UI still awaits P2-01 adoption.
- The complete source grammar and normative fixture expectations exist under `P1-01`. The pure ranged parser and safe
  renderer exist under `P1-02`; the lossless book-index reader, strict splice primitive, and order planner exist under
  `P1-03`. No retained UI or persistence path uses them yet.
- The Tauri page disables the public global object and enforces the D-017 CSP. P0-05 removed the inherited preview,
  EPUBCheck, cover-save, desktop-open, and EPUB-association boundaries. P1-07 removes the inherited broad project
  commands and loopback asset server, then registers only the managed-book commands plus the unrelated EPUB Save dialog.
