# Plainchant Prose User Guide

Plainchant Prose is an offline-first, plain-text long-form writing application for novelists and non-fiction authors.
Your book folder remains readable outside Prose, IndexedDB keeps a recoverable working copy, and finished manuscripts
leave Prose as a one-way EPUB 3.3 handoff to Plainchant Scribe.

This guide describes only implemented behaviour in the v0.1 release. Supported v0.1 platforms (`D-013`) are Linux
desktop (Tauri v2 `.deb`) and Chromium browser or installable PWA.

For the normative file grammar, see [SOURCE_FORMAT.md](SOURCE_FORMAT.md).

## Working in Plainchant Prose

- **Starter manuscript:** An empty library opens *The Lantern at Low Tide*. You can reopen it anytime from
  **Plainchant Prose Guide** using **Open starter book** (`app.html`).
- **Import and edit:** Choose **Import book ZIP** to add a book folder archive, select a chapter, and choose
  **Edit chapter**. Prose saves chapter changes locally in IndexedDB as you write.
- **Single-writer lock:** One browser tab or window edits a book at a time; other open tabs can read the saved source
  until the editing lock closes.
- **Reading preview:** Toggle **Reading preview** to read the formatted chapter or follow live edits while writing.
- **Binder and Corkboard:** Use **Binder** (`Alt+Up` / `Alt+Down`) to jump between parts, chapters, and scenes or
  reorder them as undoable changes. Use **Corkboard** (`Alt+Left` / `Alt+Right` or drag-and-drop) to inspect scene
  synopses as cards and reorder scenes cleanly.
- **Find & replace:** Press `Ctrl/Cmd+F` to search across ordered chapters and replace matches atomically with one
  undo step.
- **Colour hints and Focus mode:** Enable **Colour hints** to highlight Prose syntax in the chapter editor. Choose
  **Focus mode** to hide book navigation while writing; press `Esc` to restore it.
- **Targets and narration:** Use **Targets** in the word-count bar to set optional book or chapter word targets and
  inspect daily word history. Narration time estimates count printable words using a configurable reading rate (default
  150 words per minute) and never modify source files.

## Source format

A book folder contains one `book.txt` index, ordered Markdown (`.md`) chapter files, and an optional `research/`
directory for reference notes or binary assets. Files under `research/` are ignored by word counts, Reading preview,
Binder, Corkboard, Find & replace, and manuscript exports.

### `book.txt` index

`book.txt` lists header metadata keys (`Title`, `Author`, `Language`, `Publish Date`, `Publisher`, `Series`), optional
`Part:` headings, and chapter `.md` paths in reading order. Prose preserves untouched lines, unknown `book.txt` entries,
byte-order marks, and CRLF or LF newline styles across edits and structural moves.

### Chapter Markdown marks

- Headings: `#`, `##`, `###`
- Scene break: `* * *`, `---`, or `___` on its own line (`Alt+Shift+S` inserts a scene break on a blank line)
- Scene synopsis: `= ` at the start of a line (shown on Corkboard cards, excluded from printable word counts and exports)
- Emphasis: `**bold**` (`Ctrl/Cmd+B`) and `*italic*` (`Ctrl/Cmd+I`)
- Blockquote: `> ` at the start of a line
- Author note: `[[author note]]` (`Alt+Shift+N`)
- Boneyard (cut prose): `/* cut text */` (`Alt+Shift+B`)
- Footnotes: inline `[^label]` matched with a `[^label]: definition` line

Author notes, synopses, and boneyards are hidden in Reading preview, excluded from printable word counts, and omitted
from Scribe EPUB handoffs. Unclosed `[[` notes, unclosed `/*` boneyards, missing or duplicate footnote labels, and
invalid `book.txt` structures trigger export-blocking diagnostics that must be resolved before exporting EPUB or DOCX.

## Folder backups and working copies

- **Authoritative files:** Your `book.txt` and `.md` chapter files remain the primary source. Parsed models are derived
  and never serialized over untouched source.
- **Browser and PWA working copies:** The Chromium browser and PWA versions keep a recoverable working copy and
  emergency text buffer in local browser storage (IndexedDB). They do not link live disk folders in v0.1; use
  **Import book ZIP** to load a folder and **Save working copy ZIP** to download a portable archive backup.
- **Desktop linked folders (Linux Tauri):** Choose **Choose folder** to select a dedicated book folder through the
  native file dialog. When both copies match, choose **Set up sync** to record the initial SHA-256 sync baseline.
  Interrupted desktop writes record recovery journals and before images in `.plainchant-prose-recovery/` inside the
  book folder; keep that directory intact until recovery completes.
- **What stays local in IndexedDB:** Word targets, daily word history, manual and automatic **Versions** snapshots, and
  **Send to Scribe** handoff records live only in local IndexedDB. Moving only the book folder to another computer
  leaves that local history behind, so keep external backups of your book folder or export a working-copy ZIP before
  major revisions or machine changes.

## Conflict choices

Desktop folder synchronization compares exact and canonical SHA-256 fingerprints against the saved sync baseline.
Differences in line endings alone preserve the folder's existing newline style.

When both the working copy and the folder changed since the baseline, or when files were added or removed on either
side, Prose pauses automatic writes and opens **Review relink** (**Review folder relink**). For each changed path, choose
one action:

- **Write working copy to folder:** overwrite the disk file with your current IndexedDB working copy.
- **Use folder copy:** load the disk file into your IndexedDB working copy (Prose records a prior version in IndexedDB
  before loading).
- **Accept current state:** keep the two copies as shown without transferring bytes for that path.

You can download a **Save working copy ZIP** backup directly inside **Review relink** before clicking **Apply choices**.
Immediately before writing, Prose re-checks exact disk fingerprints; if another program modified a file after the scan,
Prose refuses to overwrite and asks for a fresh review.

## Restore and interrupted writes

- **Working-copy snapshots (**Versions**):** Open **Versions** to save named checkpoints (**Keep snapshot**), inspect
  scene-level differences (**Compare**), or open **Preview restore** and confirm **Restore version**. Every restore saves
  a `'Before restore (...)'` safety snapshot of the replaced state first and updates all affected files atomically in
  IndexedDB. If a linked desktop folder has pending recovery or newer disk changes, Prose blocks the restore until
  those folder changes are resolved.
- **Interrupted desktop writes (**Review recovery**):** If `.plainchant-prose-recovery/` contains unfinished write
  journals after a crash or disk error, Prose enables **Review recovery** (**Review interrupted folder writes**). You
  can choose **Restore saved folder files** (restores verified before images when disk bytes match what was displaced)
  or **Keep files and finish sync** (saves the agreed baseline and clears finalized journals). Unrecognized recovery
  records remain untouched for manual inspection.
- **Deleted working copies:** Soft-deleted books stay recoverable in IndexedDB for at least 30 days without automatic
  expiration. Permanent deletion requires explicit confirmation and never deletes your source folder on disk.

## Handoff ownership and late revisions

- **One-way EPUB 3.3 handoff (**Send to Scribe**):** **Send to Scribe** packages your manuscript into a deterministic,
  one-way EPUB 3.3 archive (`OEBPS/text/chapter-XX.xhtml` and `OEBPS/text/notes.xhtml`) without altering `book.txt` or
  `.md` chapters. Notes, synopses, boneyards, and `research/` are omitted.
- **Ownership boundary:** Once exported, Plainchant Scribe owns layout, typography, covers, accessibility publishing
  metadata, and retail EPUB production. Prose records the exported filename, timestamp, revision, and fingerprint in
  local IndexedDB.
- **Late revisions:** Editing your manuscript in Prose after handing off updates the status indicator to
  **Sent EPUB is stale**. Prose does not merge Scribe layout edits back into Markdown chapters. For small typos after
  layout work has begun, edit the text directly in Scribe; for larger manuscript revisions, edit in Prose, export a new
  EPUB 3.3 through **Send to Scribe**, and re-import into Scribe.
- **Reader and editor exports (**Export**):** Use **Export** to download a combined Markdown file (excluding notes,
  synopses, and boneyards unless you explicitly opt in) or a Word `.docx` manuscript for editors and agents without
  modifying your book folder.
