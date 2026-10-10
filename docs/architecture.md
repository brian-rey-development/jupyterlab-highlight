# Architecture

This page explains how the extension is put together and why. Decisions
with real alternatives have their own records in [`docs/adr`](./adr).

## Layers

```text
src/
  core/   pure TypeScript, no DOM, no JupyterLab
  dom/    reads rendered markdown (DOM only, no JupyterLab)
  lab/    JupyterLab plugins, widgets and commands
  index.ts, tokens.ts   plugin list and the public API token
```

The core owns every decision about markdown. The lab layer only collects a
selection, asks the core for a plan, shows the result and applies edits. The
core is covered by unit and property tests, the lab layer by unit tests on
fakes and jsdom for its logic and by Galata tests in a real browser for what
needs layout, such as the context menu, the tooltip and the panel.

## The core

### Analysis

`analyze(source)` parses markdown with micromark (CommonMark plus GFM) into
an mdast tree with exact source offsets, then derives

- **highlights**, found by scanning the text nodes of each paragraph,
  heading and table cell for `==` runs. Markers only pair with markers that
  share the same parent node, so a highlight can contain `**bold**` but can
  never start inside it and end outside. Escaped (`\=`) and character
  reference `=` never count, and nothing inside code, math or HTML counts.
- **notes**, footnote references written right after a closing marker and
  the definitions they point to (see ADR 0001).
- **visible tokens**, every character a reader sees once the document is
  rendered, each tied to the source range that produced it. Escapes,
  entities and continuation prefixes are resolved character by character.
  Math becomes one opaque token.
- **math ranges**, computed by a port of JupyterLab's `removeMath`, because
  JupyterLab's notion of math (including its quirks) is what matters for
  rendering. A property test compares the port with the real function.

### Selection to source mapping

The rendered DOM text and the analysis' visible tokens are aligned with a
shortest edit script (Myers diff) over non blank characters. A DOM selection
becomes a pair of token indices, then a source range. Repeated phrases are
handled because the alignment is positional, not a search. If either end of
the selection lands on a character with no counterpart (generated content,
raw HTML), mapping fails with a precise reason instead of guessing.

### Edit planning and verification

Every operation (highlight, remove, recolor, note) is a pure function from
an analysis to either a new source plus minimal edits, or a refusal reason.
Plans never trust themselves. Each candidate edit is applied, the result is
parsed again, and it is accepted only if

1. the markdown structure with highlight syntax removed is identical,
2. every emphasis delimiter run keeps its length and pairs with the same
   partner under every reading of the characters parsers disagree on (`~`,
   symbols and emoji, a backslash before a line break), simulated with
   CommonMark's own emphasis algorithm,
3. the highlights are exactly the untouched ones plus the expected new ones.

Marker placement tries, in order, the exact selection, the selection lifted
out of formatting it fully covers (`==**bold**==` instead of `**==bold==**`
when the latter would change flanking), and both again widened to whole
words. Ends inside code, math or a surrogate pair are snapped outward. If
nothing passes, the user gets a notification and the document is untouched.

Edits are computed as a character diff between the old and new source, so a
highlight is two insertions, not a rewrite of the paragraph. That keeps changes
small and plays well with real time collaboration.

### Analysis limit

`tryAnalyze` in `src/core/safe.ts` returns null for sources longer than
`MAX_ANALYZE_LENGTH`, which is 50,000 characters, for paragraphs with more
than 5,000 delimiters, and for input that overflows the stack. micromark
resolves emphasis, links and footnotes in superlinear time, and a hostile
source such as `*a** ` repeated costs about 3 s at 50,000 characters and 13 s
at 100,000, which is why the cap sits where the measured worst case stays
under a second while real notes stay far below it. A source that cannot be
analysed is not highlighted at all, it is rendered as stock markdown, and
the panel and the study sheet report it so that a missing highlight is never
silent.

### Rendering

`renderSource(analysis)` turns markers into `<mark>` tags for JupyterLab's
own markdown pipeline (ADR 0002). Tags are inserted at the same offsets the
markers occupy and are punctuation for emphasis purposes, exactly like `=`,
so the proofs above carry over to the rendered output.

## The lab layer

The files of `src/lab` are grouped by area. The names below are the real
modules. Wiring is the composition root, so it may depend on every other
area and is the only area that creates the pieces and hands them to each
other. Shared utilities are listed first because any module may use them, and
they import nothing from the other areas. The remaining areas are listed in
reading order, from the document up to the interface, and imports mostly
follow it. The panel and the export are reached from Wiring, the note
editor is shared by the popover and the panel, and `listing.ts`, which
turns a source into highlight and note records, is read by the editing UI,
the panel, the export and the public API.

| Area                  | Modules                                                                                                                                                                                                                               | Role                                                                                                                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared utilities      | `ui.ts`, `ui-constants.ts`, `timer.ts`, `keys.ts`, `geometry.ts`, `messages.ts`, `constants.ts`, `icons.ts`, `signals.ts`                                                                                                             | Small DOM helpers, timing, key intents, placement math, user facing messages, shared constants and the change signal. They depend on nothing else in the lab layer, apart from `constants.ts` |
| Document model        | `sources.ts`, `adapter-base.ts`, `file-adapter.ts`, `notebook-adapter.ts`, `text-source.ts`, `documents.ts`                                                                                                                           | One `IDocumentAdapter` per open document, exposing `IMarkdownSource` objects with `text()`, `isEditable()` and a transactional `apply(edits)`                                                 |
| Rendering             | `renderer.ts`, `hosts.ts`, `decorator.ts`, `render-guard.ts`, `analysis.ts`                                                                                                                                                           | Renderer factory swap, per host render state, `<mark>` decoration, the parser comparison and a bounded analysis cache                                                                         |
| Selection and capture | `selection.ts`, `captures.ts`, `segments.ts`, `marks.ts`, `mark-refocus.ts`, `widget-interactions.ts`                                                                                                                                 | Maps the DOM selection to source ranges, holds the segments a menu or click was captured for, finds marks and restores focus after a re-render                                                |
| Editing               | `actions.ts`, `steps.ts`, `pipeline.ts`, `refusal.ts`, `confirm.ts`                                                                                                                                                                   | Turns a capture into steps, plans and verifies them, applies them atomically per document with a save timeout, decides when to refuse and asks the confirmations                              |
| Note editing          | `note-draft.ts`, `note-editor.tsx`, `note-save.ts`, `note-route.ts`                                                                                                                                                                   | The draft state machine shared by the popover and the panel, its React editor, the save that finds the live highlight again by ordinal and the routing from a capture to its touched mark     |
| Editing UI            | `popover.ts`, `popover-session.ts`, `popover-view.ts`, `popover-parts.ts`, `popover-swatches.ts`, `popover-flow.ts`, `popover-commit.ts`, `popover-outside.ts`, `tooltip.ts`, `tooltip-render.ts`, `floating.ts`, `floating-layer.ts` | Note popover with its session, swatches, discard flow and commit, hover tooltip with its markdown renderer, floating placement                                                                |
| Panel                 | `panel.tsx`, `panel-view.tsx`, `panel-rows.tsx`, `panel-controls.tsx`, `panel-orphans.tsx`, `panel-data.ts`, `panel-deps.ts`, `panel-focus.ts`, `panel-navigation.ts`, `panel-operations.ts`, `panel-status.ts`                       | Sidebar list, inline editor, row identity, focus after removals, jump, orphan deletion and the status line                                                                                    |
| Listing               | `listing.ts`                                                                                                                                                                                                                          | Turns a source into highlight and note records for the editing UI, the panel, the export and the public API                                                                                   |
| Export                | `export.ts`, `export-commands.ts`                                                                                                                                                                                                     | The study sheet, its save and clipboard paths, and the commands that expose them                                                                                                              |
| Wiring                | `plugin.ts`, `extension.ts`, `commands.ts`, `menu.ts`, `settings.ts`, `styles.ts`, `registry.ts`, `api.ts`                                                                                                                            | Plugin activation, command ids and labels, the context submenu, settings, the generated palette stylesheet and the public `IHighlightRegistry`                                                |

The core owns the markdown decisions, `src/dom` maps rendered text (`text.ts` reads the rendered tokens and `selection-map.ts` aligns a DOM selection with an analysis), and
only the lab layer imports JupyterLab.

### Two adapter paths

A markdown file open in the viewer and a notebook are different widgets with
different models, so each has its own adapter behind one interface.
`MarkdownFileAdapter` wraps a `MarkdownDocument` and exposes a single source
whose host is the viewer's renderer node. `NotebookAdapter` wraps a
`NotebookPanel` and exposes one source per markdown cell, with the host being
the rendered output of that cell. Both build their sources through
`textSource`, which talks to the Yjs backed shared model through three
methods only (`getSource`, `updateSource`, `transact`), and both report
changes through the same `changed` signal. `isEditable()` is false for a
cell whose metadata says `editable: false` or that is read only, and an
adapter reports `readOnly` for a read only document, so the editing layer can
refuse with a precise message instead of failing halfway. Everything above
the adapters is written against `IDocumentAdapter` and never checks which
kind of document it has, except to word messages such as cell numbers.

### Snapshots and the stale guard

A selection capture, a popover and a panel row all carry the source text
they were created from, which is the snapshot. Editing code never re-plans
against whatever the document says now. The popover and the inline editor of
the panel plan their edits on the snapshot they were opened on, and
`HighlightActions` applies the result only when the live text of the source
still equals it. Runs are queued per document, so two quick commands such
as a double `Alt H` are processed one after the other, and the second one is
planned on the text the first produced or, if it was captured earlier,
refused as stale. A multi cell action plans every step first and applies all
of them or none, in one transaction. A stale refusal tells the user to
select again and leaves the document alone.

### Safety nets in the lab layer

- Before applying a plan the touched blocks are rendered with JupyterLab's
  actual `IMarkdownParser`, with and without the change, and compared with
  marks stripped (`render-guard.ts`). marked deviates from CommonMark in a
  few corner cases, so this check makes the guarantee hold for the parser
  the user really has.
- The snapshot of the selection must still match the document when the
  command runs, otherwise the action is refused as stale.
- Locked cells, read only documents and sources over the analysis cap are
  refused or skipped before any plan is made.
- A rendered host is interactive only when its marks are exactly the ones
  the analysis produced, because shared content can carry forged
  `<mark class="jp-hl">` elements.
- Edits go through the shared model inside one transaction, so they reach
  the undo history and jupyter-collaboration as a single change. The Yjs
  undo manager of JupyterLab merges changes made within its default capture
  timeout of 500 ms, an external fact of Yjs that this extension neither sets
  nor reads, so an undo can also revert an edit made just before or after the
  highlight, and an edit made after a longer pause is undone on its own.
  Color and note chosen in the popover are applied together, so they are
  never split across two undo steps.

### Export

`export.ts` builds the study sheet with `studySheet` from the core and
writes it through the contents manager. The first line of a saved sheet is a
marker comment (`sheetMarker`) containing the percent encoded document name, which does not depend on the
interface language and identifies a sheet as belonging to that document.
Before writing, the target is looked up. A 404 means absent, any other error
is reported and stops the save, an existing file always asks for
confirmation with Cancel as the default button, and an existing file that
lacks this document's marker diverts the sheet to `<stem>-<ext>-highlights.md`.
A busy flag keeps a double click from opening two dialogs.

## Lifecycle

All state lives in objects created by the plugin's `activate` function.
Listeners, signals, commands, menu items, styles and the renderer factory
are registered through one disposable set that `deactivate` disposes. The
documented global side effects are one `<style>` element in `document.head`
and the note tooltip and popover nodes attached to `document.body` while
visible.
