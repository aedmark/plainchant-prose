# Changelog

This file records implemented user-visible changes. Blueprint and repository-maintenance changes stay in HANDOFF and
the roadmap.

## Unreleased

## [0.1.0] - 2026-11-29

### Added

- Write in a dedicated **Books** workspace with a `book.txt` index, ordered Markdown (`.md`) chapters, and an ignored
  `research/` directory (`P1-01`–`P1-03`, `P2-01`).
- Start with *The Lantern at Low Tide*, a two-chapter Markdown manuscript; **Open starter book** in **Plainchant Prose
  Guide** reopens the same working copy and retains edits (`P2-01`).
- Import bounded book `.zip` archives into IndexedDB via **Import book ZIP** (`BookArchive`), edit chapters with an
  exclusive per-tab Web Lock, autosave with emergency text recovery, and use **Focus mode** (`Esc`) and **Colour hints**
  (`P1-04`, `P1-05`, `P2-01`).
- Insert author notes (`Alt+Shift+N`), boneyard cut marks (`Alt+Shift+B`), scene breaks (`Alt+Shift+S`), bold
  (`Ctrl/Cmd+B`), and italic (`Ctrl/Cmd+I`) with exact-range undo and redo (`P2-01`).
- View live **Reading preview** (omitting private notes, synopses, and boneyards), **Binder** (`Alt+Up` / `Alt+Down`
  part/chapter/scene navigation and undoable reordering), **Corkboard** (`Alt+Left` / `Alt+Right` or drag-and-drop
  synopsis cards), and whole-book **Find & replace** (`Ctrl/Cmd+F`, `P2-02`–`P2-05`).
- Track live printable word counts, optional **Targets** and 730-day UTC streak history, configurable **Narration**
  estimates (default 150 wpm), **Versions** snapshots with scene-aware compare and safety-snapshotted multi-file
  restore, combined **Markdown** export, and **Word `.docx`** export (`P4-01`–`P4-06`).
- Export a deterministic, one-way **EPUB 3.3** handoff via **Send to Scribe** with footnote diagnostics, stale-handoff
  detection, and compatibility verified against Plainchant Scribe (`d867df4c`) and EPUBCheck `5.4.0` (`P3-01`–`P3-06`).
- Link dedicated desktop book folders on Linux (Tauri v2 `.deb`) with opaque process-only dialog authority, `openat2`
  confinement, SHA-256 **Compare copies**, **Set up sync**, **Review relink** conflict resolution, **Save working copy
  ZIP**, and **Review recovery** for interrupted `.plainchant-prose-recovery/` writes (`P1-06`, `P1-07`, `P5-02`,
  `P5-04`).
- Installable offline-first Chromium PWA with `sw.js` network-first caching, atomic cache upgrades, accessible focus
  traps, skip links, reduced-motion support, light/dark themes, and [the User Guide](USER_GUIDE.md) (`P5-01`, `P5-03`,
  `P5-06`).

### Changed

- Retired the inherited HTML/CSS/JS Studio workspace, Stage, Inspector, and Prism syntax assets; saved legacy v2
  projects remain accessible for explicit **Export ZIP** recovery or permanent deletion under **Legacy projects**
  (`P5-08`, `D-057`).

### Security

- Confirmed GitHub private vulnerability reporting (`D-015`) with a 7-day maintainer acknowledgement window and hardened
  native bounds (`O_NONBLOCK`, `MAX_RESEARCH_DEPTH = 32`, `ENOSPC` temp/recovery cleanup, `D-055`).

### Known limitations accepted for 0.1.0 (`D-013`, `D-058`)

- Supported v0.1 platforms are Linux `x86_64` (`.deb`) and Chromium (`Google Chrome 158.0.8127.88`). Windows, macOS,
  Firefox, Safari, mobile browsers, `.rpm` (`rpmbuild` absent), and `.AppImage` (`appimagetool` absent) are unsupported
  or untested.
- Manual assistive-technology checks (Orca/AT-SPI2, physical keyboard-only walkthrough, 200% OS zoom, forced-colors, IME
  + AT), interactive packaged WebKitGTK chooser/watcher click-through, real filesystem-mount exhaustion (deterministic
  `ENOSPC` fault injection passed), and interactive GUI reading-system inspection (`Calibre 9.19` CLI passed;
  `ebook-viewer` GUI, Foliate, Apple Books, Kindle, Kobo, Thorium, and Readium untested) remain unverified.

<!-- On the first user-visible implementation, add only the headings that contain entries: Added, Changed, Fixed,
Removed, or Security. On release, rename Unreleased to the semantic version and date, then create a new Unreleased
section. -->
