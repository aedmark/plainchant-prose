# Decisions

This append-only record keeps choices that a future session might otherwise re-litigate. Accepted decisions govern
implementation. Proposed decisions describe the blueprint's current recommendation and require maintainer acceptance
before code relies on them. A reversal adds a later decision and marks the earlier one superseded.

## D-001 Static vanilla JavaScript frontend  (2026-11-12, status: accepted)

**Context:** The maintainer's brief inherits the suite's static, inspectable architecture. Plainchant and Scribe both
separate pure logic from browser integration and run without a frontend build.

**Decision:** Pure logic lives in UMD modules under `src/*.js`; ordered classic scripts under `src/app/*.js` connect
the DOM, IndexedDB, service worker, and native bridge. The frontend has no framework, build step, or runtime package
dependency. Tauri v2 and test oracles sit outside this frontend rule.

**Alternatives:** A framework and bundler add a build and package supply chain. ES modules prevent the suite's current
`file://` development path and change its classic-script structure.

**Consequences:** Application globals and script order need structure tests. Complex parsing, archive, and export code
is maintained locally or copied with lineage.

**Review trigger:** A required capability cannot be implemented or safely maintained with platform APIs and the
approved copied modules.

## D-002 Book files are authoritative  (2026-11-12, status: accepted)

**Context:** The product exists to avoid an opaque project format. The maintainer selected `.md` for chapter files.

**Decision:** A book folder contains one `book.txt` index and ordered `.md` chapter files. Those files are the
authoritative manuscript. IndexedDB is a recoverable working copy and history store; parsed models are derived. The app
never serializes a derived model over an untouched file. Edits and structural operations use source-range splices.

**Alternatives:** A JSON project model would create a second truth and could reformat hand edits. One combined Markdown
file makes independent chapter sync, navigation, and recovery more costly.

**Consequences:** Every parsed node that can be edited needs a reliable source range. Unknown metadata and unrecognized
Markdown remain in the source. Folder conflicts are a first-class workflow.

## D-003 One Markdown file per chapter  (2026-11-12, status: accepted)

**Context:** The brief left chapter files versus scene files open. The maintainer chose chapter files.

**Decision:** Each ordered manuscript entry in `book.txt` names a `.md` chapter. Scene breaks and optional synopses
divide scenes inside that file. Chapter moves splice the index; scene moves splice chapter text, including across two
chapter files when requested.

**Alternatives:** One file per scene simplifies card movement but makes the folder noisy, weakens the Scribe chapter
mapping, and requires another grouping layer.

**Consequences:** Cross-chapter scene movement needs an atomic, recoverable multi-file transaction. Large-chapter
performance and newline preservation need fixtures.

**Review trigger:** Real books demonstrate that scene-range movement is unreliable or cannot meet measured performance
budgets; see `P6-03`.

## D-004 Copy suite code with recorded lineage  (2026-11-12, status: superseded by D-016)

**Context:** Plainchant already contains relevant editing, storage, outline, statistics, versions, compare, file-sync,
narration, focus, finding, and Tauri patterns. The maintainer chose a recorded copy and wants a shared API considered
later.

**Decision:** `P0-03` copies only selected files from one recorded Plainchant commit. A lineage digest lists every file,
source commit, relevant source decisions, adaptations, and removed behaviour. Fixes do not flow automatically in
either direction. `P6-01` considers a shared suite API after Prose exposes stable common boundaries.

**Alternatives:** A Git fork carries unrelated screenplay history. A shared library now would design an API before
Prose's multi-file requirements are known. Copying without a digest loses the explanation behind inherited guards.

**Consequences:** Copied security and data-loss fixes must be compared manually across repositories. The initial
observed source reference is Plainchant commit `173a2ff` on 2026-11-12; the copy item records the actual full hash.

## D-005 One-way EPUB 3.3 handoff to Scribe  (2026-11-12, status: accepted)

**Context:** Prose owns drafting and Scribe owns layout and publication. Scribe already imports EPUB files.

**Decision:** Send to Scribe creates an EPUB 3.3 with package metadata from `book.txt`, a navigation document,
ordered XHTML chapters, scene breaks as `<hr/>`, and Scribe-compatible notes. Synopses, author notes, and boneyards are
excluded. Prose records the sent source revision. Scribe owns its imported files after handoff.

**Alternatives:** Directly writing a Scribe project couples two repositories and storage schemas. Round-trip merge
needs stable chapter identity and layout-preserving replacement rules that do not exist.

**Consequences:** A correction after handoff is made in Scribe or requires a new handoff and repeated layout work.
The UI must explain that ownership changes at handoff.

**Review trigger:** Repeated late-revision loss justifies the separately designed `P6-02` workflow.

## D-006 EPUBCheck and Scribe are separate handoff oracles  (2026-11-12, status: accepted)

**Context:** EPUB validity does not prove that Scribe interprets the manuscript as intended. Scribe compatibility does
not prove EPUB conformance.

**Decision:** Export fixtures run through EPUBCheck when available and through a pinned Scribe version or commit.
Reports identify both versions. A missing oracle prints "not run" with its reason. Deliberately malformed controls
prove that each oracle can reject relevant failures.

**Alternatives:** A locally authored validator grades its own output. Scribe-only tests miss package conformance; an
EPUBCheck-only test misses application-level interpretation.

**Consequences:** CI can pass deterministic tests while reporting an unavailable oracle separately. Release evidence
must name every oracle that actually ran.

## D-007 Offline-first working copy with controlled folder synchronization  (2026-11-12, status: accepted 2026-11-13)

**Context:** The browser needs crash recovery and installability; the desktop app needs real book folders. A multi-file
working copy can diverge from disk.

**Decision:** IndexedDB stores each book and file separately, plus versions, UI metadata, file fingerprints, and a
handoff log. The editor saves to IndexedDB first. Folder synchronization compares canonical content and the last synced
fingerprint before any disk write. An external change produces a load, keep, or conflict choice. Multi-file operations
use a recoverable intent record so interruption can be completed or rolled back.

**Alternatives:** Writing disk on every keystroke increases partial-write and watcher risk. Treating disk modification
time as identity misses replacements and coarse timestamp changes. Treating IndexedDB as authoritative violates D-002.

**Consequences:** Schema adoption waits for upgrade and recovery tests in `P1-04`. Targets, streaks, versions, and
handoff records remain in IndexedDB for v0.1. A portable backup is later work, and moving only the book folder does not
move this history.

## D-008 Native access is dialog-scoped and folder-confined  (2026-11-12, status: accepted 2026-11-15)

**Context:** A Tauri webview with general filesystem or shell access would turn rendered manuscript content into a
native security boundary.

**Decision:** `select_book_folder(bookId)` is the only grant entry point. Rust keeps the canonical selected root,
owning book identifier, root descriptor, and random opaque authority identifier in process memory. Renderer absolute
paths never grant or restore access, the same root cannot belong to two live books, and restart requires another native
dialog. Commands accept validated relative managed paths only: `book.txt`, root chapter `.md` files, and ordinary
descendants of `research/`.

Linux file reads and mutations resolve from the retained root descriptor with `openat2`, `RESOLVE_BENEATH`,
`RESOLVE_NO_SYMLINKS`, and `RESOLVE_NO_MAGICLINKS`. A system that cannot provide that confinement fails closed.
Symlinks in the managed set block the operation. Case-folded NFC aliases block the scan. Unknown root entries are
reported as ignored warnings. Scans cap the managed set at 10,000 files and 256 MiB, one research file at 64 MiB, and
manuscript text at the existing 5,242,880 UTF-16-code-unit limit. Results expose relative paths, kinds, sizes, and
exact and canonical SHA-256 only.

Every mutation repeats the expected exact fingerprint inside Rust. Replacement atomically exchanges a same-directory
temporary file with the live entry and verifies the exact bytes actually displaced; a mismatch exchanges them back.
Deletion similarly quarantines, verifies, and restores a mismatched entry. New files use no-replace semantics. Watch
events carry only the authority identifier and a generation, coalesce at 250 milliseconds, and request a complete
scan. The shell exposes no general filesystem, loopback asset server, or shell command. The public Tauri global
remains disabled under the strict CSP.

**Alternatives:** Tauri's broad filesystem plugin exposes more capability than the writing workflow needs. Browser-only
directory access does not cover all intended desktop platforms.

**Consequences:** Native linked folders are a Linux v0.1 capability. Relative diagnostics can name a failed file;
absolute personal paths and manuscript bytes stay inside Rust. Permission loss pauses synchronization and requires a
new dialog selection. P2-01 still owns adoption by the retained editor UI.

## D-009 Manifold documentation is repository memory  (2026-11-12, status: accepted)

**Context:** The maintainer asked for full adoption of the Manifold template.

**Decision:** This repository uses `AGENTS.md`, `ROADMAP.md`, and the documents under `docs/` as their named sources of
truth. `tools/check_docs.py` stays identical to the Manifold source until a dedicated change says otherwise.

**Alternatives:** A single design document makes current state, durable decisions, verification, and history age at the
same rate. Chat-only decisions disappear between sessions.

**Consequences:** Changes update the owning document in the same work. A clean checker run proves internal document
consistency only.

## D-010 Source grammar remains deliberately smaller than Markdown  (2026-11-12, status: accepted 2026-11-13)

**Context:** The `.md` extension improves portability, while the app promises predictable structure and avoids layout
syntax. The brief defines only a small Markdown core plus Fountain-derived marks.

**Decision:** The first parser recognizes only documented Prose constructs. The first `#` heading is the chapter
title; `##` through `######` are printable section headings with their standard Markdown levels. Raw HTML, tables,
reference links, and unlisted Markdown syntax stay literal or produce diagnostics; they are never executed or silently
discarded. The grammar defines precedence, escaping, malformed-input recovery, and exact source ranges before
implementation.

**Alternatives:** Full CommonMark expands the parser and creates ambiguity with Prose notes, boneyards, and scene
cards. Silently normalizing unknown syntax would rewrite author intent.

**Consequences:** Heading depth remains portable to ordinary Markdown editors. The narrower inline and block grammar
still needs explicit fixtures before implementation.

## D-011 Research stays in an optional ignored directory  (2026-11-13, status: accepted)

**Context:** Q-002 asked how supporting research belongs beside a book without leaking into manuscript order or
handoff output. The maintainer selected an optional directory of ordinary files.

**Decision:** A book folder may contain `research/` with any ordinary supporting files. `book.txt` does not list the
directory. Prose ignores its contents during binder construction, manuscript search, word counts, preview, and export.
Footnotes are the only v0.1 citation mechanism interpreted by Prose.

**Alternatives:** Listing research in `book.txt` mixes source material with reading order. Leaving the convention
undefined weakens book-folder portability.

**Consequences:** Prose never promises to open, index, synchronize independently, or validate research files. Folder
backup tools still carry the directory because it is inside the writer's book folder.

**Review trigger:** Authors need searchable research, citation-library integration, or selective handoff attachments.

## D-012 Linked folders belong to Tauri in v0.1  (2026-11-13, status: accepted)

**Context:** Q-004 asked whether the browser build should use Chromium's File System Access API. Supporting two folder
adapters would double the conflict and permission surface before the workflow is proven.

**Decision:** Tauri owns linked-folder editing in v0.1. The Chromium browser and PWA use IndexedDB books plus explicit
book-folder import and export. Browser directory handles are outside the supported release contract.

**Alternatives:** Direct Chromium folder access offers convenience but adds a browser-specific permission and watcher
model. Calling it experimental would still create user data that needs support.

**Consequences:** Browser import and export need a safe, explicit folder package or multi-file workflow. The browser UI
does not show a linked-folder control.

**Review trigger:** The Tauri workflow is stable and browser users demonstrate demand for persistent directory access.

## D-013 Linux desktop and Chromium PWA are the v0.1 platforms  (2026-11-13, status: accepted)

**Context:** Q-005 asked which release environments the maintainer can test.

**Decision:** v0.1 supports the Tauri desktop application on Linux and the browser or installable PWA in Chromium.
Windows, macOS, Firefox, Safari, mobile browsers, and other Chromium-derived browsers receive no v0.1 support claim
without separately recorded evidence.

**Alternatives:** A three-desktop release would claim platforms unavailable for maintainer verification. A browser-only
release would omit the authoritative linked-folder workflow.

**Consequences:** Automated checks may run elsewhere, but release evidence must include real Linux desktop and Chromium
results. Documentation names untested environments directly.

**Review trigger:** Repeatable test access becomes available for another platform or browser.

## D-014 AI-assisted MIT licence  (2026-11-13, status: accepted)

**Context:** The maintainer supplied the BeSpoke repository's AI-assisted MIT licence as the source and requested the
Plainchant Prose title with only Andrew Edmark and Arantor as the human contributors.

**Decision:** `LICENSE` adapts that text to Plainchant Prose, retains the permissive MIT grant and human-computer
contribution acknowledgment, and names Andrew Edmark and Arantor as the Humans.

**Alternatives:** The standard short MIT text omits the requested AI-assistance acknowledgment. GPLv3 would impose a
copyleft condition the maintainer did not select.

**Consequences:** Copies or substantial portions include the copyright notice, acknowledgment, and permission notice.
Security reporting is governed separately by D-015.

## D-015 GitHub private vulnerability reporting  (2026-11-13, status: accepted)

**Context:** Q-006 still needed a private security-reporting path. The maintainer will enable GitHub's private
vulnerability reporting for the repository.

**Decision:** SECURITY directs reporters to the repository's private vulnerability-reporting form in GitHub's
Security area. Reports remain private while the maintainer investigates and coordinates disclosure. Enabling and
maintaining the repository setting belongs to the maintainer.

**Alternatives:** A published email address adds a separate inbox and spam surface. Public issues expose details before
assessment.

**Consequences:** The reporting form is unavailable until the maintainer enables the setting on the existing GitHub
repository. Before then, reporters use an established private channel with the maintainer.

## D-016 Scribe is the foundation; Plainchant supplies writing modules later  (2026-11-13, status: accepted)

**Context:** P0-03 initially named Plainchant as the copy source. Its editor is a working single-document screenplay
application, but its shell, persistence, and tests assume one Fountain string. The maintainer directed the foundational
scan to Plainchant Scribe. Scribe already has a multi-file IndexedDB project, cross-file versions and undo, Markdown
and EPUB modules, Tauri folder commands, an offline shell, and a 313-test Node harness.

**Decision:** P0-03 copies the released Scribe application, tests, fonts, icons, and Tauri shell from commit
`e2b22186a481afb6b0180d0883ce21d393ae7352`, without its Git history or project documentation. The full known-green
copy is the measurable baseline; Phase 0 then renames, hardens, and removes Scribe-only layout features. Plainchant
commit `173a2ff0660b1304be89d439efd217f24c749c4b` remains the recorded secondary source for prose-editor, outline,
statistics, compare, narration, focus, and writing-specific interaction work when those roadmap items begin.

**Alternatives:** Copying Plainchant first would require replacing its single-string store before the app matches the
book-folder boundary. Selecting isolated Scribe modules would lose the working dependency closure and make removals
impossible to measure against a green baseline.

**Consequences:** The first copy contains substantial EPUB-layout UI that Prose will remove. It also inherited Scribe's
global Tauri object and absent page CSP; P0-04 corrected those page-boundary gaps under D-017. Prism and bundled fonts
bring their licence notices. Copied Scribe tests describe the baseline only; a passing result does not prove Prose
behaviour.

**Review trigger:** Phase 0 evidence shows a smaller foundation can retain the multi-file, recovery, export, and native
boundaries with materially less removal risk.

## D-017 Strict CSP permits only the generated Stage bridge  (2026-11-13, status: accepted)

**Context:** P0-04 disables Tauri's public global namespace and adds a strict page CSP. The inherited Stage uses
sandboxed blob and `srcdoc` frames, author CSS, local blob images, and one application-generated interaction script.
A policy copied unchanged from Plainchant blocked those generated elements and silently disabled Stage editing.

**Decision:** The Tauri page allows only same-origin application scripts plus the fixed
`plainchant-prose-stage` nonce. `Project.assemblePreview` strips every imported script and event handler before
inserting the one nonce-bearing bridge script. A test supplies hostile imported markup with the known nonce and proves
that it is removed. The policy allows inline CSS inside the sandboxed Stage because rendering
the writer's styles is the feature, while all network-bearing directives stay confined to self, data images, or local
blob URLs. Frames are limited to self and blob. Objects, forms, foreign ancestors, and unmarked inline scripts are
refused.

The browser calls only `window.__TAURI_INTERNALS__`; `withGlobalTauri` remains false.

**Alternatives:** Allowing `unsafe-inline` for scripts would authorize imported inline code if a sanitizer regressed.
Removing the Stage bridge in P0-04 would mix feature removal into the rename and lose the measurable P0-03 baseline.
Externalizing the generated bridge would require redesigning its per-render state immediately before P0-05 reviews
whether the inherited Stage remains at all.

**Consequences:** The nonce is an authorization marker, not a secret. Safety depends on inserting it only after the
retained Stage pipeline removes imported scripts, which the Node suite enforces. Headless Chrome must exercise a
generated Stage under the exact policy after CSP, preview, or bridge changes. P0-05 removed the EPUB Stage, network
preview, and native event bridge. The generic local Stage still needs inline author CSS, blob images, and its generated
interaction bridge, so the page policy remains unchanged after review.

**Review trigger:** Prose removes or replaces the retained generic Stage, adds another executable frame, or Tauri
changes its internal bridge.

## D-018 Source conflicts remain explicit until the writer resolves them  (2026-11-14, status: accepted)

**Context:** `P1-01` needed deterministic metadata and malformed-source behaviour without letting a parser choose a
writer's intent. Duplicate metadata, unknown keys, and private unclosed marks can each produce a plausible model while
hiding a different source interpretation.

**Decision:** [The source-format contract](SOURCE_FORMAT.md) defines the complete v0.1 grammar. `Title`, `Author`, and
`Language` are required metadata; `Publish Date`, `Publisher`, and `Series` are optional. A generalized
`Custom: Name = value` form preserves accepted project-specific metadata without assigning an EPUB meaning.
Duplicates have no automatic winner. Unknown keys, duplicates, path conflicts, title conflicts, and broken footnotes
remain visible until the writer explicitly resolves them. Unclosed notes and boneyards remain literal and block export
to protect private material. Every export reruns the complete conflict check.

**Alternatives:** First- or last-occurrence precedence silently selects source that may be stale. Discarding unknown
metadata weakens the plain-files promise. Treating private unclosed marks as printable risks disclosure. Blocking all
unsupported Markdown would make ordinary hand-edited files unnecessarily fragile.

**Consequences:** Editing can continue with warnings and conflicts, while preview uses only unambiguous data. Source
resolutions are explicit, undoable range edits. `P1-02` returns half-open UTF-16 ranges so JavaScript slicing, editor
selection, and later splices share one coordinate system. Safely literal unsupported Markdown does not block export.

**Review trigger:** Real books require repeatable duplicate precedence, custom metadata needs an accepted handoff
mapping, or UTF-16 ranges cannot support a target editor without lossy conversion.

## D-019 Order splices preserve ambiguous source in place  (2026-11-15, status: accepted)

**Context:** `P1-03` needs to reorder parts and chapters without reserializing `book.txt`. Blank lines, unusual spacing,
duplicate text, and comment-like unknown lines may carry meaning to a person even though the v0.1 grammar does not
interpret them.

**Decision:** The lossless index reader gives every recognized part and chapter line a source-range identity. A reorder
accepts exactly one complete permutation of those identities and returns one splice spanning the first through last
recognized order record. Recognized line bodies move between the existing record slots; intervening blank-line source
stays in place. Metadata and source outside the splice remain byte-identical. An unknown line within that span blocks
the operation until the writer explicitly resolves it. Unknown lines outside the span remain untouched. Exact ordered
source comparison rejects a stale index before producing an edit.

**Alternatives:** Serializing a derived model would normalize hand formatting and discard unknown source. Attaching an
unknown line to the preceding or following record would guess intent. Path text cannot identify duplicate lines, while
range identities remain distinct.

**Consequences:** Reordering remains available while ordinary path conflicts are visible, but an ambiguous unknown
line pauses the specific structural operation. Applying the inverse permutation restores every original UTF-16 code
unit. A later UI must reread after each accepted edit because ranges and identities belong to one source revision.

**Review trigger:** Real books need comments with defined attachment semantics, or retaining blank lines in fixed slots
produces surprising part or chapter movement.

## D-020 IndexedDB v3 preserves legacy data and serializes book revisions  (2026-11-15, status: accepted)

**Context:** `P1-04` needs durable multi-file recovery without reinterpreting the retained Scribe-derived version-2
database as Prose books. IndexedDB upgrades, quota failures, corrupt records, concurrent tabs, and interrupted
multi-file operations can each lose work if they collapse into a reset or last-writer-wins path.

**Decision:** `plainchant_prose` version 3 adds separate stores for books, files, UI state, version headers and files,
intents, targets, folder-link metadata, and handoffs. The inherited version-2 stores remain unchanged for compatibility
and recovery. Book and file records use a monotonic book revision. Every change checks its expected revision inside the
same serialized readwrite transaction that writes all affected files. Version headers and file images are atomic.
Multi-file intents retain exact before and after images in `prepared` or `applied` state; cancel, complete, finalize,
and rollback proceed only when the recorded book revision and contents still match.

Schema inspection is non-destructive. Invalid or orphan records and missing or unknown stores make the connection
read-only and return structured recovery problems; a higher database version is a separate refusal. Quota, blocked
upgrade, transaction abort, closed connection, and stale revision also keep distinct codes. Folder-link records carry
only display metadata and bounded content fingerprints; paths and permission grants stay outside persistent authority.
Book records include soft-deletion time, while expiry and emergency-buffer reconciliation remain `P1-05`.

**Alternatives:** Migrating packed inherited projects into Prose books would guess source structure. One record per
book makes multi-file recovery, research limits, and selective version inspection opaque. A broadcast-only lock cannot
prevent two tabs from writing after the same revision; IndexedDB transaction serialization can. Resetting invalid data
would trade an implementation problem for manuscript loss.

**Consequences:** The physical version stores use `bookVersions` and `bookVersionFiles` because the inherited
`versions` name remains occupied. Text is capped at 5,242,880 UTF-16 code units per file, binary research at 67,108,864
bytes per file, and a book at 10,000 files and 268,435,456 stored bytes. Binary research requires a content fingerprint.
Pending intents remain visible warnings until an exact resolution is possible. UI adoption, autosave timing, 30-day
expiry, emergency text, and folder authorization remain later roadmap work.

**Review trigger:** Real book sizes exceed a limit, a browser cannot preserve atomic transactions under the supported
matrix, or P1-05 recovery needs another durable intent state.

## D-021 Emergency recovery is revision-exact and deletion remains explicit  (2026-11-15, status: accepted)

**Context:** `P1-05` must preserve edits across a forced close without turning localStorage into another complete book
database. It must also define what happens when a save races later typing, another tab changes the revision, an intent
is pending, storage fails, or a deleted book crosses the brief's 30-day boundary.

**Decision:** Editor-pending state and folder-sync dirty state remain separate. Text autosave uses a 1,500-millisecond
IndexedDB debounce. A synchronous localStorage write runs after 250 milliseconds of idle time and on manual save,
visibility loss, or page hide. Its versioned per-book record contains the base revision, exact after-images for every
dirty text file, and explicit removal paths. Binary research commits immediately without entering localStorage. One
save writes all observed dirty files in one revision; generation tokens preserve edits made during that transaction.

Startup applies the buffer only at its exact base revision, clears it when the durable files already equal the after
images, and retains it for every conflict, pending intent, deleted or missing book, invalid record, or read-only
database. The app never chooses a recovery winner. Empty text is content, omission is not deletion, and an explicit
change cannot remove the last durable chapter. Cross-tab notices carry only a book identifier and revision.

Soft deletion creates a new book revision. Thirty days is a guaranteed restore period. Expiry produces a warning and
never triggers physical deletion. Restore and delete forever are explicit actions. Permanent deletion requires the
exact book identifier, removes every local record owned by that book and its emergency buffer, and leaves disk files
alone. A localStorage failure preserves its older value, starts an IndexedDB save, and becomes a blocking recovery
state if durable storage also fails.

**Alternatives:** Writing the whole book into localStorage duplicates sensitive content and exceeds common quotas.
Clearing the buffer when a transaction starts loses the only recovery copy on abort. Last-writer-wins reconciliation
hides concurrent changes. Automatic cleanup after 30 days can destroy the only remaining working copy.

**Consequences:** `src/book-recovery.js` owns pure validation, reconciliation, and retention status.
`src/app/book-persistence.js` owns browser timers, lifecycle flushes, storage calls, and revision-only broadcasts.
The Books editor adopts this session in `P2-01` under D-026. Recovery buffers may remain past 30 days until the writer
explicitly deletes them.

**Review trigger:** Real manuscripts exceed localStorage before the 250-millisecond write can complete, supported
browsers cannot finish the synchronous lifecycle write, or editor integration needs a recovery choice absent from the
state machine.

## D-022 Folder synchronization uses exact preflights and user-resolved three-way conflicts  (2026-11-15, status: accepted)

**Context:** `P1-06` needs one conflict contract for a multi-file book while `P1-07` still owns the native commands.
Newline-only differences must not cause unnecessary writes, and canonical comparison must not erase byte-order marks,
blank endings, or an external edit that lands after a scan. Browser transfer needs the same book-folder limits without
retaining browser directory authority.

**Decision:** A last-synced snapshot, the IndexedDB working copy, and a fresh folder snapshot form the three-way input.
Each entry carries SHA-256 fingerprints for exact bytes and canonical content. Canonical text changes CRLF and lone CR
to LF and preserves every other character, including empty content, trailing newlines, and a byte-order mark. Existing
disk newline style is retained when Prose writes text; a new file uses LF. Modification times and watcher events only
request another complete bounded scan.

Local-only change writes, disk-only change creates a working-copy version and loads, and equal canonical changes only
advance the snapshot. A simultaneous change, external deletion, unconfirmed local deletion, disk addition, path
collision, or ambiguous rename pauses all folder mutation. The writer chooses use disk, keep the Prose copy while
paused or unlinked, export elsewhere, or compare. Disk additions require import or ignore. Disk deletion requires
restore or acceptance. A Prose deletion can reach disk only after explicit confirmation, an unchanged exact disk
fingerprint, and a recovery snapshot. Rename evidence is advisory only when one removed and one added path have the
same unique exact fingerprint. Case or Unicode-normalization aliases remain conflicts.

Every write rereads the exact fingerprint before replacement. A mismatch leaves both disk and IndexedDB unchanged by
that operation. An unresolved issue anywhere pauses every disk mutation in that scan. A partial multi-file attempt
does not advance the last-synced snapshot; the next complete scan derives the remaining operations from the old
snapshot and current bytes. Folder-link persistence contains display metadata and bounded fingerprints only. Native
paths, dialog grants, and process authority remain in Tauri memory and require explicit relinking after restart.

Chromium and the PWA use an explicit bounded ZIP containing `book.txt`, chapter `.md` files, and `research/` content.
They never persist a directory handle. The package caps entries at 10,000, one file at 64 MiB, and total expanded
content at 256 MiB; it rejects absolute, traversal, control-character, duplicate, case-colliding, and
Unicode-colliding names before import.

**Alternatives:** Modification times miss replacements and coarse-timestamp edits. Normalizing a final newline changes
source meaning. Per-file conflict progress can leave a folder in an unexplained mixed state. Persisted paths or browser
handles turn display metadata into durable filesystem authority.

**Consequences:** `src/filesync.js` owns pure snapshot decisions. `src/app/book-sync.js` owns Web Crypto fingerprints,
IndexedDB versions, preflight coordination, and an abstract in-memory folder adapter; `P1-07` supplies the concrete
Tauri implementation and repeats the expected fingerprint inside each atomic native command. `src/book-archive.js`
owns explicit browser transfer. The retained studio UI does not call these Prose APIs; `P2-01` adopts them with the
editor and conflict interface.

**Review trigger:** A supported filesystem cannot provide an atomic expected-fingerprint replacement, real books
exceed a package limit, or conflict usability needs another preserving choice.

## D-023 Native mutations retain recovery material until synchronization is durable  (2026-11-15, status: accepted)

**Context:** An atomic replacement protects one file from a torn write, but a multi-file synchronization can still
stop after some replacements. IndexedDB and the last-synced folder snapshot must become durable before native before
images can be discarded.

**Decision:** Before create, replace, delete, or move changes a managed file, Rust writes a journal and any prior bytes
under `.plainchant-prose-recovery/` on the selected filesystem. The hidden directory is the sole exception to the
ordinary book-folder contract and is never a manuscript or research entry. Each operation returns an opaque identifier.
`ProseBookSync` retains those identifiers through its final full folder scan and `folderLinks` transaction, then calls
the native finalize command. A failed final scan or IndexedDB write leaves recovery material in place. Rollback first
checks the operation's resulting exact fingerprint, restores the before image in reverse order, and refuses to erase a
later external edit. Recovery files do not expire automatically. A restart reports their presence as a warning.

**Alternatives:** Removing a backup immediately after rename loses the only native before image during partial group
failure. Time-based cleanup can erase the evidence needed after a long interruption. Storing recovery bytes in
IndexedDB splits the native operation across filesystems before disk mutation is safe.

**Consequences:** A failed finalize can leave a small hidden recovery directory that the writer must resolve through a
later UI. Scans ignore its contents except for the warning. Normal finalization accepts operation identifiers owned
by the active authority. The separate reviewed recovery boundary verifies persistent records after restart (D-037).

**Review trigger:** A supported filesystem cannot keep recovery and managed files on the same filesystem, or P2-01
needs a richer interrupted-operation recovery interface.

## D-024 Chapter emphasis commands insert Markdown delimiters  (2026-11-28, status: accepted)

**Context:** The maintainer asked for a review of Plainchant Web features and confirmed Prose's Markdown direction.
Plainchant Web's Stage toolbar in `f36ef12325282e852e03cc984248c649a85ecafe` applies Bold and Italic to CSS styling.
Prose stores semantic emphasis in chapter source under D-010.

**Decision:** Offer Add bold and Add italic in the Edit menu and as editor shortcuts. Each command wraps selected
plain text on one line in a chapter title, section heading, paragraph, or quote, leaves boundary whitespace in place,
and goes through the existing undo path. The planner verifies the resulting emphasis span against the Prose parser.

**Consequences:** The first `P2-01` slice works on `.md` files open in the retained shell. Book-session adoption
remains part of `P2-01`.

## D-025 A ZIP import creates a new working copy  (2026-11-28, status: accepted)

**Context:** A portable book ZIP carries source paths and bytes under D-012 and D-022. It has no Prose book ID or
working-copy revision.

**Decision:** Each successful ZIP import creates a new book ID and writes the book and its files in one IndexedDB
transaction. Import leaves same-title books and their history intact. Book titles come from an unambiguous `book.txt`
title, with the ZIP filename as a library label when needed. The import preserves the original index text.

**Consequences:** Reimport can create another copy of the same source. Linking or applying external changes to an
existing working copy follows the separate revision and fingerprint contract in D-022.

## D-026 One tab edits a working copy at a time  (2026-11-28, status: accepted)

**Context:** In Chromium 158.0.8127.88, two sessions at the same revision overwrote the shared emergency record
before either committed. IndexedDB revision checks protect the durable copy and run after the emergency write.

**Decision:** The maintainer chose one editable tab per book. The Books workspace acquires an exclusive Web Lock named
for the book ID before opening a `ProsePersistence` editor session or reconciling emergency text. Other tabs can
load the saved snapshot. Finishing or leaving the editor waits for a successful local save before releasing
the lock. When a tab exits, the browser releases ownership and the existing lifecycle buffer supports reopening.

**Alternatives:** Concurrent editing with independent buffers would preserve multiple unsaved copies and require a
reconciliation workflow. The single-writer rule retains the per-book buffer and the IndexedDB revision guard.

**Consequences:** Browsing remains available when a window cannot acquire a Web Lock. Chapter editing requires the
API in the current app context. A packaged Linux Tauri window still needs verification.

## D-027 The starter is a persistent Prose working copy  (2026-11-28, status: accepted)

**Context:** The inherited studio default opened an HTML, CSS, and JavaScript demo even though Prose's book editor
was ready for Markdown manuscripts.

**Decision:** Startup opens Books when there is no legacy project to resume or the project source exactly matches
the old demo. An empty books store creates a regular working copy of *The Lantern at Low Tide*. Help and the legacy
library can open the same sample on demand. The sample has a fixed ID, so racing first launches share one record and
reopening it preserves sample edits.

**Consequences:** Legacy projects and old demo records remain accessible in the legacy library. Saved edits to a
legacy project still allow it to resume. The sample follows the same chapter editing and persistence rules as other
books.

## D-028 The Books workspace is a main application view  (2026-11-28, status: accepted)

**Context:** D-027 opened the starter inside a dialog. Clicking its backdrop exposed the inherited dual-pane studio
and left the writer without the book in view.

**Decision:** Books is a persistent main view. Its heading, status, surrounding space, and Escape do not navigate.
Entering the legacy workspace requires opening a legacy project or resuming one on startup under D-027. Navigation
away from an active chapter saves and releases the editing session before switching. Legacy projects remain available
through a separate library action while the compatibility surface is needed.

**Consequences:** Legacy studio removal stays tracked in `P5-08`, with a recovery or export path for saved legacy
projects.

## D-029 Focus mode keeps chapter editing and save status visible  (2026-11-28, status: accepted)

**Decision:** Focus mode hides the Books header and source navigation while a chapter is open for editing. The
chapter title, save status, and editing controls stay in view. Escape or the toggle restores navigation. The mode
belongs to the current editing session and ends when leaving the chapter editor.

**Consequences:** The same textarea, selection, undo history, and persistence session serve both layouts. Focus mode
requires no persisted preference or operating-system fullscreen permission.

## D-030 Colour hints use chapter parser ranges and a measured fallback  (2026-11-28, status: accepted)

**Decision:** Colour recognized Prose delimiters in a passive layer derived from the chapter parser. The textarea
owns input, selection, and undo. Show the layer only when it reproduces the editor's text and its measured wraps
line up. If measurement fails, restore ordinary textarea text and show a reason independent of the save status.

**Consequences:** Colour hints can be retried or turned off in the chapter toolbar. The current rendering budget is
128 Ki UTF-16 code units and 4,096 marks per chapter. Forced-colour mode uses the native textarea. These constraints
apply to hint rendering. `P2-06` measures actual long-manuscript performance before changing the budget.

## D-031 Folder selection grants a read-only check before synchronization  (2026-11-28, status: accepted)

**Decision:** The desktop Books workspace uses the native chooser and bounded scan to select or relink a folder.
An ordinary selection needs a `book.txt` descriptor. A pending-recovery scan can be shown even when the index is
absent. The workspace displays the recovery warning and offers a rescan and explicit release of access.

**Consequences:** The first selection remembers only display metadata and an empty fingerprint list. Relinking
leaves any existing nonempty baseline intact. Folder commands in this slice stop at selection, scan, and release.
Live grants stay in memory. A new process requires another native selection. D-033 defines approval for reuse of
a remembered baseline before synchronization can write to a reselected folder.

## D-032 Folder comparison reports differences in the saved revision  (2026-11-28, status: accepted)

**Decision:** Compare copies reads one saved book revision and a fresh bounded scan of the selected folder. It
reports exact matches, newline-only text differences, content changes, paths present on either side, and case or
Unicode filename collisions. Pending recovery and editor changes outside the saved revision remain visible.

**Consequences:** Comparison uses no remembered baseline, chooses no conflict resolution, and writes neither copy.
It remains available during relink review.

## D-033 Relinking requires explicit baseline approval and file choices  (2026-11-28, status: accepted)

**Context:** Folder access stays in memory. A new chooser grant can point to a different folder with the same
display name. Matching every saved fingerprint would exclude folders edited outside Prose between sessions.

**Decision:** The writer can approve reuse of a saved baseline after reviewing differences for the selected
folder. Each difference requires an explicit choice before any write. Existing exact fingerprint preflight,
conflict pause, recovery, and deletion safeguards still apply.

**Consequences:** Display metadata remains informational. Review relink applies approved choices under D-035.
Selection and comparison remain read-only with respect to manuscript files.

## D-034 Reading preview follows the selected chapter and its live source  (2026-11-28, status: accepted)

**Decision:** Reading preview starts off. In Books it replaces saved source for a chapter in read-only mode and
shares the chapter surface during editing. The editor and preview sit side by side at wide widths and stack at
narrow widths. Focus mode temporarily hides the preview. An open preview redraws its changed top-level blocks
from escaped parser output at most once per animation frame.

**Consequences:** The editor retains its source, selection, undo history, and save session. The preview uses
the in-memory text of the selected chapter while editing and the loaded snapshot when reading saved source.

## D-035 Relink approval binds to one exact review and one live grant  (2026-11-28, status: accepted)

**Decision:** Review relink displays each change from the saved baseline in either copy, including newline-only
changes and differences the writer already resolved outside the app. Applying consumes the approval, takes the
editor's per-book lock, reloads the exact fingerprints, and checks for recovery. A complete scan after the preflight
reads checks for changes on other paths. The native command repeats the exact targeted check before writing.

**Consequences:** The reviewed workflow can write local-only changes, use a folder file after a recoverable local
version, or accept existing agreement. Simultaneous content changes can use the folder copy or remain unresolved
(D-022). Every unresolved choice, possible rename, filename collision, or incompatible file representation keeps
the group paused. First-link baseline setup and journal recovery remain separate. The selected folder and approval
remain in memory. The final exact scan must match the expected result before saving the baseline and finalizing
the native journals.

## D-036 The first sync baseline requires agreement between the copies  (2026-11-28, status: accepted)

**Decision:** The writer chooses Save initial baseline after comparing the first pair of copies. Every managed
path must be present on both sides with the same contents. Newline-only differences are allowed.

**Consequences:** Setup records only the folder fingerprints and display metadata. A fresh scan and the per-book
editor lock bind the approval to the exact reviewed copies. The IndexedDB transaction requires the reviewed
working-copy revision, zero pending intents, and an empty baseline. Content differences, name collisions, or
outstanding recovery keep setup unavailable.

## D-037 Interrupted folder writes require reviewed recovery evidence  (2026-11-28, status: accepted)

**Decision:** After restart the writer reselects the folder. Restore requires each backup's exact fingerprint
to match the saved baseline and each live target to match the journal's recorded result. A retry can clear an
already-restored journal when the live file matches the baseline before image. Finish requires agreeing copies,
saves their exact folder snapshot, then clears the reviewed records. Both actions take the book editor lock and
recheck the review.

**Consequences:** Rust inventories bounded, confined journals and verifies the whole reviewed set and exact target
before each restore. Recovery exposes relative filenames and states. Unrecognized records require manual review.
Files created without a baseline before image can be kept by finishing an agreeing sync. Recovery grants stay in
memory.

## D-038 Typing helpers insert recognized Prose marks explicitly  (2026-11-28, status: accepted)

**Decision:** The Books editor has explicit keyboard commands for an author note, a boneyard, and a scene break.
The helpers use the parser to confirm the intended mark and apply one source splice through the chapter undo
path. A scene break uses an empty line. These commands preserve the selection or place the caret for the next edit.

**Consequences:** The existing Plainchant typing workflow at commit `173a2ff0660b1304be89d439efd217f24c749c4b`
provides lineage for keyboard-triggered edits. Prose implements its own grammar checks. Native text input remains
literal and structural commands leave surrounding bytes intact.

## D-039 Folder deletion can update the working copy after versioning  (2026-11-28, status: accepted)

**Decision:** A reviewed folder deletion offers either restoring the working-copy file to the folder or accepting
the deletion into the working copy. Acceptance versions the working copy and requires the projected index to
stop listing a removed chapter. The last-chapter guard still applies. Relink review can save the reviewed working
copy as a separate ZIP.

**Consequences:** Leaving a choice unresolved, or finding a filename collision or possible rename, keeps
synchronization paused. Saving a separate ZIP uses a native save dialog with a new filename.

## D-040 Binder structural moves commit as one undoable multi-file intent  (2026-11-28, status: accepted)

**Decision:** `BookChange` derives the binder from `book.txt` and parsed chapter scenes, plans part and chapter
reorders through `BookIndex.reorder`, and plans within- or cross-chapter scene moves through exact source-range
splices. Structural moves flush pending chapter edits, verify exact before-images, and commit through one prepared,
applied, and finalized IndexedDB intent in `ProsePersistence.applyChange`. Each move records an exact inverse plan so
one undo or redo restores all affected files byte-for-byte.

**Consequences:** Untouched scenes, metadata, line endings, and byte-order marks stay intact. Unclosed private marks,
missing chapter titles, and marks straddling a scene break refuse scene movement rather than corrupting source.
Cross-chapter moves and index reorders update the binder selection and announce the result for assistive technology.

## Held tensions

### T-001 Portable writing history and clean book folders  (2026-11-12, status: resolved by D-007)

**Owner:** Maintainer.

**Claim A:** Targets, streak history, versions, and handoff records should travel with a book across computers.

**Claim B:** A book folder should remain ordinary manuscript files, without an opaque application database or hidden
state that another editor might damage.

**Why both hold:** Portability is part of the plain-files promise, while histories and versions are not manuscript
content and may be large.

**Cost of holding both:** The blueprint cannot promise that writing history survives moving only the folder.

**Resolution:** v0.1 keeps this history in IndexedDB and documents the portability limit. A later explicit backup may
carry it without placing an opaque sidecar inside every book folder.

### T-002 Product independence and copied-code drift  (2026-11-12, status: held)

**Owner:** Maintainer.

**Claim A:** Prose needs independent release, storage, and product boundaries, with no runtime dependency on sibling
repositories.

**Claim B:** Editing, recovery, and file-safety fixes should not diverge across several Plainchant applications.

**Why both hold:** A recorded copy supports the first release, while multiple copies raise maintenance cost.

**Cost of holding both:** Security and data-loss fixes need manual comparison until a stable shared boundary exists.

**Review trigger:** `P6-01`, or the second relevant copied-module bug that requires parallel fixes.

## Open questions

- **Q-001** ~~Which additional headings belong to the Prose grammar?~~ Answered 2026-11-13: `##` through `######`,
  with the first `#` reserved for the chapter title (D-010).
- **Q-002** ~~How do research files and citations live in a book folder?~~ Answered 2026-11-13: optional `research/`,
  ignored by manuscript features and export; footnotes are the interpreted v0.1 citation form (D-011).
- **Q-003** ~~Where do targets, streaks, versions, and handoff records live in v0.1?~~ Answered 2026-11-13: IndexedDB;
  portable backup is later work (D-007).
- **Q-004** ~~Does v0.1 support linked folders in Chromium?~~ Answered 2026-11-13: no; Tauri owns linked folders, and
  the browser uses IndexedDB with explicit import and export (D-012).
- **Q-005** ~~Which platforms does v0.1 support?~~ Answered 2026-11-13: Linux desktop and Chromium browser or PWA
  (D-013).
- **Q-006** ~~What licence and private security-reporting path should the repository publish?~~ Answered 2026-11-13:
  the supplied AI-assisted MIT terms (D-014) and GitHub private vulnerability reporting, enabled by the maintainer
  (D-015).
- **Q-007** ~~Can more than one tab edit the same book?~~ Answered 2026-11-28. One tab edits each book and other tabs
  can read its saved source (D-026).
- **Q-008** ~~What evidence authorizes reuse of a saved synchronization baseline after path-free relink?~~
  Answered 2026-11-28. The writer approves reuse after review and explicitly chooses how to resolve every
  difference before any write (D-033).
