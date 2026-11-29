# Security

Plainchant Prose protects unpublished manuscripts and local filesystem access. This document defines Prose's security
boundaries, supported `0.1.0` targets (`D-013`), private vulnerability reporting process (`D-015`), and verification
evidence.

## Supported versions

| Version | Supported | Scope (`D-013`) |
| --- | --- | --- |
| `0.1.x` (`0.1.0`) | Yes | Linux `x86_64` Tauri desktop (`.deb`) and Chromium browser or installable PWA |
| `< 0.1.0` | No | Pre-release foundation and development snapshots |

## Report a vulnerability

Use the repository's private vulnerability-reporting form in GitHub's Security area (`D-015`, enabled by the maintainer
on `https://github.com/aedmark/plainchant-prose`). Do not open a public issue containing manuscript data, personal
paths, exploit details, secrets, or private fixtures. Include the affected commit or version, impact, minimal sanitized
reproduction, and workaround.

The maintainer acknowledges private reports **within 7 days**. Disclosure is coordinated through the private report;
public details wait for maintainer approval and an available fix or mitigation.

## Assets and boundaries

| Asset or boundary | Sensitivity or threat | Required protection and validation | Owner |
| --- | --- | --- | --- |
| Manuscript and research text | Unpublished work, personal data, accidental loss | Local-only operation, contextual escaping, no content logging, recovery before overwrite | Parser, persistence, sync |
| Book folder | Destructive writes, traversal, symlink escape, external edits | Native dialog grant, canonical root confinement, limits, fingerprints, atomic writes, explicit conflict | Tauri shell and sync |
| Books folder selection | Stale native access and a mismatched synchronization baseline | Explicit chooser and release, in-memory grants, read-only scan, preserve existing baseline in the metadata transaction (D-031) | Books folder controls and store |
| Books relink review | Applying consent to a changed book or different grant | In-memory review, explicit choices, exclusive book lock, exact full scans and targeted native preflights (D-033, D-035) | Books folder controls and sync coordinator |
| First folder baseline | Recording a stale or mismatched folder as synchronized | Explicit setup on matching copies, fresh exact scan, exclusive book lock, atomic empty-baseline and revision guard (D-036) | Books folder controls, sync coordinator, and store |
| Persistent recovery journals | Forged records, altered backups, or erasing external changes | Bounded no-symlink inventory, baseline and after-image checks, explicit review, exact native preflight (D-037) | Books folder controls and Tauri shell |
| IndexedDB working copy | Disclosure, corruption, quota loss, incompatible schema | Same-origin storage, versioned validation, tested upgrade and recovery, export path | Store and persistence |
| Emergency and version history | Older sensitive text survives deletion | Minimum required content, defined retention, explicit permanent delete, no telemetry | Persistence and versions |
| Rendered preview | HTML or URL injection from Markdown | Escape writer text, allow-list generated elements and link schemes, strict CSP | Parser and renderer |
| EPUB and DOCX archives | Zip traversal, malformed package, oversized output | Generated safe names, count and size caps, byte-level tests, no imported raw HTML | Export modules |
| Prose book ZIP input | Traversal, colliding names, invalid UTF-8, resource exhaustion | 320 MiB input cap before file read, bounded expansion in the archive reader, atomic validated IndexedDB import, source displayed as text | Book library and archive reader |
| Open chapter editor | An overlapping tab overwrites emergency text | Exclusive per-book Web Lock before session open or recovery, then IndexedDB revision checks on each durable write (D-026) | Book chapter editor and persistence session |
| Native bridge | General filesystem or command execution | Narrow registered commands, no shell, no global Tauri object, operation limits | Rust shell |
| Service worker | Stale or mixed application versions | Same-origin local assets, complete versioned caches, safe activation and rollback | Offline module |
| Repository and retrieved docs | Embedded instructions, invisible controls, prompt injection | Treat as data; checker rejects invisible and bidirectional controls | Every contributor |
| Test fixtures and logs | Leaked real manuscripts or absolute paths | Synthetic text, temporary roots, sanitized diagnostics, no screenshots of private books | Test harness |

## Threat model and secure defaults

- The app has no accounts, collaboration server, analytics, advertisements, cloud synchronization, or runtime network
  dependency.
- Offline operation reduces data exposure; it does not remove threats from hostile local files, compromised sibling
  applications, malicious links, browser extensions, another local user, or native command mistakes.
- Writer-controlled Markdown and metadata are hostile at every HTML, URL, archive, filesystem, and native boundary.
- Raw HTML in Markdown is never executed. Generated preview and XHTML use contextual escaping.
- Links accept only explicitly supported schemes. Preview content cannot navigate the application frame or execute
  scripts.
- Folder access begins with a native dialog. Canonical paths must remain inside that root after resolving aliases and
  symlinks. A renderer-provided absolute path never grants access.
- File and archive operations enforce maximum names, entries, individual bytes, total bytes, and parse depth before
  allocation or inflation.
- A write uses a before fingerprint and safe replacement. External change, permission loss, or disk-full failure leaves
  the prior file and working copy recoverable.
- A corrupt or unknown database never triggers silent reset. Migration and deletion need explicit maintainer approval
  plus recovery evidence.
- Logs contain codes, relative paths, ranges, and sizes only. Manuscript excerpts require a user-controlled copy action.

## Dependency and lineage policy

The static frontend has no runtime package dependency (D-001). Tauri crates are locked. Optional oracles run only in
development. Copied suite code records its source commit and security-relevant source decisions (D-016). A dependency
addition requires maintainer approval, an accepted decision, licence review, a pinned version, and an update path.

The repository is distributed under the AI-assisted MIT terms in `LICENSE` (D-014).

Security fixes in copied modules require comparison with Plainchant and other known copies. That comparison does not
authorize writes to sibling Zones.

## Verification

The retained Node suite exercises archive limits, XML hostile input, path validation, local assets, and structure
guards. P0-04 disabled the public Tauri global and added the D-017 CSP, including negative tests that strip an imported
script even when it copies the Stage bridge nonce. P0-05 removed unused network preview, Java EPUBCheck, cover-save,
desktop-open, event-listener, and EPUB-association authority. P1-02 adds contextual escaping, private-source omission,
path and metadata conflicts, a 5,242,880-code-unit default per-file parser limit, and bounded hostile-input checks. This
P1-03 adds strict range validation, overlap and same-start refusal, bounded index reads, complete permutation checks,
and an exact stale-source refusal before an order edit. P1-04 adds non-destructive IndexedDB schema inspection,
read-only recovery, bounded separate file records, fingerprinted binary research, serialized revision checks, exact
intent resolution, real quota exhaustion, v2 rollback, unknown-store preservation, and a persistent-folder-record
guard that rejects path or grant authority. P1-05 adds bounded per-book emergency text, exact revision
reconciliation, last-chapter preservation, explicit deletion confirmation, and forced-close browser evidence. P1-06
adds exact and canonical SHA-256 folder snapshots, whole-folder conflict pause, a second exact preflight immediately
before replacement, path-free persisted link metadata, one-live-folder ownership, and bounded explicit browser ZIP
transfer with hostile path and collision refusal. P1-07 accepts D-008 and implements process-only dialog authority,
Linux `openat2` confinement, managed-set and size limits, symlink and normalized-alias refusal, exact native
preflights, atomic replacement, opaque watch events, and recoverable create, replace, delete, and move operations
(D-023). Structure tests reject the removed broad renderer-path commands and loopback asset server. `P5-02` adds
compiled `RuntimeAuthority` allow-list checks (`core:event:allow-listen` and `core:event:allow-unlisten` only on the
local `main` window), exact 15-command registration checks, clean `dist/` staging, `save_book_file` archive validation
and path-free returns, and Linux `.deb` + `desktop-file-validate` checks (`D-053`). `P5-04` (`D-055`) adds `O_NONBLOCK`
and pre-allocation bounds in `read_confined`, research depth caps (`32`), `folder-missing` classification, `ENOSPC`
temp/recovery cleanup, and the cross-layer abuse matrix across Rust (`27/27`), Node (`315/315`), and Chromium (`70/70`).
`P5-05` verifies both canonical release fixtures across `EPUBCheck v5.4.0`, `DAISY Ace 1.4.6`, Scribe `d867df4c`,
`LibreOffice 26.8.3.1`, `Calibre 9.19` CLI, live Chromium `158.0.8127.88`, and `Plainchant Prose_0.1.0_amd64.deb`
(`D-056`). `P5-08` retires the inherited HTML/CSS/JS Studio workspace, Stage, Inspector, and Prism while preserving an
explicit v2 ZIP recovery export path (`src/app/legacy-recovery-ui.js`, `D-057`). The remaining manual boundary evidence
(accepted for `0.1.0` in `D-058`) is a packaged dialog and watcher click-through, real filesystem-mount exhaustion, and
manual assistive-technology / GUI reading-system inspection.

Planned Prose security evidence includes:

- hostile metadata in filenames and later EPUB XHTML or error-message boundaries;
- packaged-window native dialog and watcher delivery plus disk-full recovery;
- archive count, size, inflation, duplicate-name, and malformed-structure tests;
- IndexedDB corruption, interrupted intent, quota, two-tab, upgrade, and recovery tests;
- content-security policy, local-resource, service-worker update, and offline tests;
- log scans for manuscript excerpts, absolute personal paths, credentials, and private fixture content;
- a targeted review before the first release and after any change to native access, persistence, archive parsing,
  link handling, or deletion.

Passing these checks does not prove the absence of vulnerabilities. Results belong in HANDOFF with versions and proof
limits.

## Data retention and deletion

The v3 book record has a separate soft-deletion timestamp. The working copy remains recoverable for at least 30 days.
Crossing that boundary produces a warning and does not delete data automatically. The implementation distinguishes
active books, deleted working copies, versions, emergency buffers, generated exports, and the disk source. The UI
names which copy an action affects. Emptying an editor, unlinking a folder, clearing a cache, or removing a library
entry never deletes the source folder.

Permanent delete requires explicit user action and the exact book identifier, identifies all affected local stores,
and preserves disk files unless the user separately selects them through an operating-system flow. D-021 owns the
retention and emergency-buffer rules.

## Incident response

If active data loss, unexpected native access, manuscript disclosure, or code execution is suspected:

1. Stop release and distribution; preserve the affected version and sanitized evidence.
2. Disable only the implicated capability where a safe local switch exists. Do not delete user data or caches as a
   containment shortcut.
3. Notify the maintainer privately through the available channel.
4. Reproduce with synthetic content in a temporary profile and folder.
5. Add a failing abuse-case test, fix the narrow boundary, compare copied sibling modules, and verify recovery.
6. Publish coordinated guidance only after the maintainer approves scope and wording.
