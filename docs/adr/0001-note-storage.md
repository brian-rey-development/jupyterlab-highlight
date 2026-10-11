# ADR 0001. Where highlight notes are stored

| Field    | Value                 |
| -------- | --------------------- |
| Status   | Accepted              |
| Date     | 2026-10-09            |
| Deciders | Maintainers           |
| Syntax   | Version 1 (see below) |

## Context

A highlight (`==text==` or `==color:text==`) can carry a note written in
markdown. The note has to live somewhere. The requirements are

1. The note persists in the document or travels with it when the file is
   copied, renamed, committed or opened by a collaborator.
2. It is readable as plain text and produces small, reviewable diffs.
3. It survives edits to the surrounding text, including edits made outside
   JupyterLab.
4. It is never orphaned silently. If the highlight disappears the note must
   stay visible or be reported.
5. It degrades gracefully in viewers that know nothing about this extension
   (GitHub, VS Code, nbviewer, plain `cat`).
6. One mechanism works for `.md` files and for notebook markdown cells.

## Options considered

### A. Footnote syntax

```markdown
The model is ==stateless==[^hl-1] by design.

[^hl-1]: It keeps no memory between calls.
```

- Plain markdown. GitHub and most GFM renderers already show the note as a
  numbered footnote, so the document reads well without the extension.
- The link between highlight and note is a label, not an offset, so
  editing text anywhere else never breaks it.
- Diffs are local, one line for the reference and a few for the note.
- Multi paragraph notes use the standard four space continuation indent.
- Orphans are detectable. A definition nobody references, or a reference
  without a definition, is visible in the source and can be reported.
- In a notebook, the definition lives at the end of the same cell, so the
  cell stays self contained when moved, copied or split.
- The cost is a second place in the text. Deleting the
  highlighted words by hand leaves the definition behind (handled as an
  orphan, see below). Labels must be unique per cell or file.

### B. Inline attribute or bracket syntax

```markdown
==stateless=={note="It keeps no memory between calls."}
```

- Single location, easy to parse.
- Not standard. Every other viewer prints the raw attribute text inside the
  paragraph, which ruins reading. Long or multi paragraph notes do not fit
  on one line and need escaping of quotes and braces. Diffs of a long
  paragraph become one huge changed line.

### C. Sidecar file

`notes.md.highlights.json` next to the document, keyed by offsets or quotes.

- Leaves the document untouched.
- Does not travel with the document (rename, copy, email, upload). Offsets
  break as soon as the text is edited outside JupyterLab, and quote anchors
  are ambiguous for repeated phrases. Notebooks would need a second
  mechanism. Hidden coupling between two files is easy to orphan silently.

### D. Notebook or cell metadata

`cell.metadata.highlights = [...]`

- Invisible in the rendered cell, structured.
- Does not exist for `.md` files. Hidden from people reading the source and
  from most diff tools (JSON noise). Positions inside the cell drift when
  the cell is edited by anything that does not know about the metadata, and
  jupyter-collaboration merges metadata and source independently.

## Decision

Use option A, footnote syntax, for both `.md` files and notebook cells.

- A footnote reference written immediately after the closing `==` (no
  space) attaches that footnote to the highlight. Any label works, so
  existing footnotes can be reused.
- Notes created by the extension get labels `hl-1`, `hl-2`, ... (prefix
  configurable), choosing the smallest unused number in the cell or file.
- New definitions are appended at the end of the cell or file, separated by
  one blank line. Removing a note removes exactly that separator again, so
  adding then removing a note restores the original bytes.
- Several highlights may share one definition. Editing it changes the note
  for all of them, and it is deleted only when the last reference goes.
- Footnote definitions are not part of the document text. Highlights are not
  recognised inside them and selections inside them are refused.

### Orphans and dangling references

- A definition nobody references is an orphan. The renderer escapes it so it
  stays visible as text in JupyterLab (otherwise a one word note would turn
  into an invisible link definition), and the highlights panel lists it
  with a delete action.
- A highlight whose reference has no definition gets a "Note missing"
  marker. Writing a note for it creates the definition with the existing
  label.

## Consequences

- Readers without the extension see `==text==` literally plus a footnote,
  which is acceptable and still meaningful.
- JupyterLab's markdown parser (marked) does not support footnotes, so the
  extension hides attached definitions from the rendered output and shows
  notes in a tooltip and popover instead.
- Edit planning must keep the reference, the definition and the blank line
  separator consistent. This is covered by round trip tests.

## Syntax versioning and migration

The syntax is plain markdown, so documents carry no version marker; adding
one would be noise in every file. The rules are

1. Syntax version 1 is what this ADR and the README describe. The version is
   documented here only and is not a constant in the code, because nothing at
   runtime branches on it.
2. Later versions may only add forms. Every document valid under version 1
   must keep parsing to the same highlights and notes.
3. If a breaking change is ever unavoidable, it ships with a command that
   rewrites documents from the old form to the new one, is opt in, and is
   announced in the changelog with a major version bump.
