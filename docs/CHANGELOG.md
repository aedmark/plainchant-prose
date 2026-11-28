# Changelog

This file records implemented user-visible changes. Blueprint and repository-maintenance changes stay in HANDOFF and
the roadmap.

## Unreleased

### Added

- Add bold or italic to selected text on a single line of an open `.md` chapter through the Edit menu or
  `Ctrl/Cmd+B` and `Ctrl/Cmd+I`. Each command inserts Markdown marks in one undoable edit (`P2-01`).
- Import a Prose book ZIP from **File → Books** to save a local working copy. Select a chapter and choose **Edit
  chapter** to edit and autosave it. Each book has one editable tab, with saved source readable in other tabs
  (`P2-01`).
- Start with *The Lantern at Low Tide*, a two-chapter Markdown manuscript. **Open starter book** in Help reopens
  the same working copy and keeps any edits (`P2-01`).
- Write in a persistent Books workspace. **Legacy projects** opens the saved-project library separately (`P2-01`).
- Choose **Focus mode** while editing a chapter to hide book navigation. Save status stays visible, and `Esc`
  restores navigation without moving the selection (`P2-01`).
- The chapter editor colours recognized Prose marks. It restores ordinary text and explains why if the colour layer
  falls out of alignment. Use **Colour hints** to turn the colours off or retry (`P2-01`).
- Desktop Books can select or relink a folder, check for pending recovery, and release folder access (`P2-01`).
- Use **Compare copies** in desktop Books to review file differences between the saved revision and selected
  folder, including newline-only changes and filename collisions (`P2-01`).
- Use **Reading preview** to read a formatted chapter or follow drafts as you edit. Author notes, cut text, and
  scene synopses stay in the source. The preview follows the workspace theme (`P2-02`).
- Use **Review relink** on the desktop to authorize reuse of a saved baseline and choose how to apply each
  difference. Prose asks for a fresh review if the book or folder changes (`P2-01`).
- Use **Set up sync** to save the first desktop folder baseline when the copies agree. Setup accepts
  newline-only differences (`P2-01`).
- Use **Review recovery** after interrupted desktop writes to restore verified folder files or finish sync when
  the copies agree (`P2-01`).
- Insert author notes, cut-text marks, and scene breaks with chapter shortcuts and undo them as source edits
  (`P2-01`).
- Desktop relink can accept a folder deletion into a versioned working copy after checking the book index or
  save the reviewed working copy as a separate ZIP (`P2-01`).

<!-- On the first user-visible implementation, add only the headings that contain entries: Added, Changed, Fixed,
Removed, or Security. On release, rename Unreleased to the semantic version and date, then create a new Unreleased
section. -->
