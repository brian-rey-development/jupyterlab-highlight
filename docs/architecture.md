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

Imports run one way. `src/core` imports nothing from `src/dom`, `src/lab`
or JupyterLab, `src/dom` imports only `src/core`, and `src/lab` imports both
plus JupyterLab. The tables below state the imports of every area, and
`scripts/check-architecture.mjs` fails when they stop being true.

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

`tryAnalyze` in `src/core/safe.ts` returns null instead of analyzing when a
source is longer than `MAX_ANALYZE_LENGTH`, which is 50,000 characters, when
`isTooCostly` in `src/core/cost.ts` says so, or when the analysis throws,
which includes a stack overflow. micromark resolves emphasis, links,
containers and footnotes in superlinear time, so a hostile source can cost
seconds at a few tens of thousands of characters. The cost model therefore
bounds the constructs that cause it before parsing, in one linear pass over
the lines.

- A container depth cap of 100 markers on one line (`LIMITS.containerDepth`).
- Per run of lines between blank lines, and per document, budgets for the
  special characters that make micromark rescan (`LIMITS` in `cost.ts`). A
  run may hold 5,000 emphasis characters, 300 declarations such as `<?`,
  3,000 tag starts and 8,000 backticks, and a document 8,000, 600, 6,000
  and 12,000 of them.
- A run may hold at most 2,500 lazy continuation lines.
- A budget of 3,000 closing brackets per document (`docClosers`), because a
  closing bracket without an opener rescans everything before it, with the
  closer of a definition label on its own line not counted.
- A work estimate for the constructs that splice the event list. Each
  container that opens adds a weight of 5 for a quote and 2 for a list item,
  and each setext underline adds 5 (`SPLICE_WEIGHT`). The estimate multiplied
  by the source length may not exceed 120,000,000 (`spliceWork`).

Fences are not tracked on purpose, so dense code can be refused, which is
cheaper than a frozen editor. `src/core/__tests__/cost.spec.ts` times every
generator of `adversarial.ts` through `tryAnalyze` and requires each to stay
under one second, whether it is accepted or refused, and
`cost-acceptance.spec.ts` requires realistic documents to be accepted. A
source that cannot be analyzed is not highlighted at all, it is rendered as
stock markdown, and the panel and the study sheet report it so that a
missing highlight is never silent.

### Rendering

`renderSource(analysis)` turns markers into `<mark>` tags for JupyterLab's
own markdown pipeline (ADR 0002). Tags are inserted at the same offsets the
markers occupy and are punctuation for emphasis purposes, exactly like `=`,
so the proofs above carry over to the rendered output.

## The lab layer

The files of `src/lab` are grouped by area, and the tables in this page are
checked against the source tree by `scripts/check-architecture.mjs`, which
fails when a module is missing from them, when a listed module does not
exist, and when the "Imports from" column differs from the imports that the
code really has (run it with `node scripts/check-architecture.mjs`). Wiring is the
composition root, so it may depend on every other area and is the only
area that creates the pieces and hands them to each other. Shared utilities
are the one area that any module may use, and they import nothing from the
other areas of the lab layer. The remaining areas are listed in reading
order, from the document up to the interface. The imports do not form a
strict stack, because the note editing and the listing areas are used from
several sides, so the last column is the authority.

<!-- modules src/lab -->

| Area                  | Modules                                                                                                                                                                                                                                                | Role                                                                                                                                                                                                                                                                                                                  | Imports from                                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Shared utilities      | `ui.ts`, `timer.ts`, `keys.ts`, `geometry.ts`, `messages.ts`, `constants.ts`, `icons.ts`, `signals.ts`, `settings.ts`, `bounded-cache.ts`, `safely.ts`, `controls.tsx`, `floating-layer.ts`, `note-links.ts`                                           | Small DOM helpers, timing, key intents, placement math, user facing messages, shared constants, the validated settings, a cost bounded cache, the guard that keeps a failing callback from reaching menus and commands, shared React controls, the process wide count of open editors and the rendering of note links | core                                                                                                                              |
| Document model        | `sources.ts`, `adapter-base.ts`, `file-adapter.ts`, `notebook-adapter.ts`, `text-source.ts`, `documents.ts`                                                                                                                                            | One `IDocumentAdapter` per open document, exposing `IMarkdownSource` objects with `text()`, `isEditable()` and `apply(edits)`, plus the tracking of the current document                                                                                                                                              | core                                                                                                                              |
| Rendering             | `renderer.ts`, `hosts.ts`, `decorator.ts`, `render-guard.ts`, `analysis.ts`                                                                                                                                                                            | Renderer factory swap, per host render state, `<mark>` decoration, the parser comparison and the analysis cache                                                                                                                                                                                                       | Shared utilities, core                                                                                                            |
| Selection and capture | `selection.ts`, `captures.ts`, `segments.ts`, `marks.ts`, `mark-refocus.ts`, `widget-interactions.ts`                                                                                                                                                  | Maps the DOM selection to source ranges, holds the segments a menu or click was captured for, finds marks and restores focus after a re-render                                                                                                                                                                        | Document model, Editing, Rendering, Shared utilities, core, dom                                                                   |
| Editing               | `actions.ts`, `steps.ts`, `pipeline.ts`, `commit.ts`, `saving.ts`, `refusal.ts`, `confirm.ts`, `change-event.ts`                                                                                                                                       | Turns a capture into steps, plans and verifies them in `EditPipeline`, commits them to the sources, saves files in the background, decides when to refuse, asks the confirmations and converts planner changes to the public change event                                                                             | Document model, Public API, Rendering, Selection and capture, Shared utilities, core                                              |
| Note editing          | `note-draft.ts`, `note-editor.tsx`, `note-save.ts`, `note-route.ts`                                                                                                                                                                                    | The draft state machine shared by the popover and the panel, its React editor, the save that finds the live highlight again and the routing from a capture to its touched mark                                                                                                                                        | Editing, Rendering, Selection and capture, Shared utilities, core                                                                 |
| Editing UI            | `popover.ts`, `popover-session.ts`, `popover-view.ts`, `popover-parts.ts`, `popover-swatches.ts`, `popover-flow.ts`, `popover-commit.ts`, `popover-outside.ts`, `tooltip.ts`, `tooltip-render.ts`, `floating.ts`                                       | Note popover with its session, swatches, discard flow and commit, hover and focus tooltip with its markdown renderer, floating placement                                                                                                                                                                              | Document model, Editing, Listing, Note editing, Rendering, Selection and capture, Shared utilities, core                          |
| Panel                 | `panel.tsx`, `panel-view.tsx`, `panel-rows.tsx`, `panel-row-note.tsx`, `panel-orphans.tsx`, `panel-data.ts`, `panel-model.ts`, `panel-identity.ts`, `panel-deps.ts`, `panel-focus.ts`, `panel-navigation.ts`, `panel-operations.ts`, `panel-status.ts` | Sidebar list, inline editor, row identity across refreshes, focus after removals, jump, orphan deletion and the status line                                                                                                                                                                                           | Document model, Editing, Export, Listing, Note editing, Public API, Rendering, Selection and capture, Shared utilities, core      |
| Listing               | `listing.ts`                                                                                                                                                                                                                                           | Turns a source into highlight and note records for the editing UI, the panel, the export and the public API                                                                                                                                                                                                           | Document model, Editing, Public API, Rendering, Selection and capture, Shared utilities, core                                     |
| Export                | `export.ts`, `export-commands.ts`                                                                                                                                                                                                                      | The study sheet, its save and clipboard paths, and the commands that expose them                                                                                                                                                                                                                                      | Document model, Editing, Listing, Public API, Rendering, Shared utilities, core                                                   |
| Wiring                | `plugin.ts`, `extension.ts`, `extension-parts.ts`, `commands.ts`, `menu.ts`, `styles.ts`, `registry.ts`, `api.ts`                                                                                                                                      | Plugin activation, the construction of every part, command ids and labels, the context submenu, the generated palette stylesheet and the public `IHighlightRegistry`                                                                                                                                                  | Document model, Editing, Editing UI, Export, Listing, Panel, Public API, Rendering, Selection and capture, Shared utilities, core |

The core owns the markdown decisions, `src/dom` maps rendered text, and
only the lab layer and the entry points import JupyterLab. The same check
covers the other source directories.

<!-- modules src/core -->

| Area            | Modules                                                                                                                                                                                                                                                                                                         | Role                                                                                                                                                                                                                         | Imports from                                                         |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Foundations     | `model.ts`, `syntax.ts`, `range.ts`, `unicode.ts`, `list.ts`, `charclass.ts`, `charmap.ts`, `tree.ts`, `treeindex.ts`, `mask.ts`, `myers.ts`, `diff.ts`, `contrast.ts`, `scopes.ts`, `emphasis.ts`, `fences.ts`, `codespans.ts`, `frontmatter.ts`, `htmltext.ts`                                                | Node and result types, the syntax of highlights and labels, ranges, character classes, tree walking, code span and fence scanning, the CommonMark emphasis algorithm, and the diff that turns two sources into minimal edits | none                                                                 |
| Source analysis | `analyze.ts`, `scan.ts`, `math.ts`, `noteindex.ts`, `notes.ts`, `excerpt.ts`, `visible.ts`, `visiblehtml.ts`, `visibletext.ts`                                                                                                                                                                                  | Parses a source, finds highlights, notes, visible tokens and math, and resolves what each visible character stands for                                                                                                       | Foundations                                                          |
| Limits          | `cost.ts`, `safe.ts`                                                                                                                                                                                                                                                                                            | The size cap and the cost model that decide whether a source is analyzed at all, and `tryAnalyze`                                                                                                                            | Foundations, Source analysis                                         |
| Verification    | `signature.ts`, `flanking.ts`, `blocks.ts`, `renderview.ts`                                                                                                                                                                                                                                                     | Structure signature without highlight syntax, emphasis delimiter pairing under every parser reading, and the changed block pairs of two documents                                                                            | Foundations, Limits, Source analysis                                 |
| Planning        | `plan/batch.ts`, `plan/blockcheck.ts`, `plan/compound.ts`, `plan/definitions.ts`, `plan/edits.ts`, `plan/highlight.ts`, `plan/mapping.ts`, `plan/mathguard.ts`, `plan/note.ts`, `plan/pieces.ts`, `plan/place.ts`, `plan/placement.ts`, `plan/recolor.ts`, `plan/remove.ts`, `plan/result.ts`, `plan/verify.ts` | Pure plans for highlight, remove, recolor and note, with marker placement and the verification that accepts or refuses them                                                                                                  | Foundations, Limits, Source analysis, Verification                   |
| Output          | `transform.ts`, `export.ts`, `links.ts`, `align.ts`, `palette.ts`                                                                                                                                                                                                                                               | The rendering hook that turns markers into `<mark>` tags, the study sheet, the alignment of rendered characters with visible tokens and the palette sanitizer                                                                | Foundations, Limits, Source analysis, Verification                   |
| Public surface  | `index.ts`                                                                                                                                                                                                                                                                                                      | The barrel that the other directories import                                                                                                                                                                                 | Foundations, Limits, Output, Planning, Source analysis, Verification |

<!-- modules src/dom -->

| Area              | Modules            | Role                                                                      | Imports from        |
| ----------------- | ------------------ | ------------------------------------------------------------------------- | ------------------- |
| Rendered text     | `text.ts`          | Reads the characters a rendered host shows, opaque elements included      | core                |
| Selection mapping | `selection-map.ts` | Aligns a DOM selection with an analysis and returns visible token indices | Rendered text, core |

<!-- modules src -->

| Area       | Modules         | Role                                                                        | Imports from    |
| ---------- | --------------- | --------------------------------------------------------------------------- | --------------- |
| Entry      | `index.ts`      | The list of plugins that JupyterLab loads                                   | Public API, lab |
| Public API | `tokens.ts`     | The `IHighlightRegistry` token and the public types                         | core            |
| Test setup | `test-setup.ts` | Vitest setup file for the jsdom project, which adds the missing `DragEvent` | none            |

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
`EditPipeline` in `pipeline.ts` applies the result only when the live text
of the source still equals it, which `isCurrent` in `steps.ts` decides.
`HighlightActions` only turns a user intent into steps. Runs are queued per
document, so two quick commands such as a double `Alt H` are processed one
after the other, and the second one is planned on the text the first
produced or, if it was captured earlier, refused as stale. A multi cell
action plans every step first, and only then commits them in one
transaction (`commit.ts`). A stale refusal tells the user to select again
and leaves the document alone.

A note editor outlives its snapshot, so its save goes through `resolveLive`
in `note-save.ts`. When the source changed, the highlight is looked up again
by ordinal and accepted only while it and every highlight before it still
have the same text, so a repeated text never makes a save land on a
neighbour, and otherwise the save is refused with a notice.

A multi cell commit is all or nothing. `commitPlanned` first checks that
every planned edit fits inside its cell, so a malformed plan is refused
before any cell is touched. It then writes every source inside one
`adapter.transact`, which on a notebook is a single transaction of the shared
model and therefore one undo step. If a write still throws, every touched
cell is put back to its captured text inside that same transaction, so the
sources end byte identical to how they began, the original error is reported
through the usual failure notification, and no change event is emitted. Only
a restore that itself throws is logged and leaves that cell as written.

### Safety nets in the lab layer

- Before applying a plan the edit is rendered with JupyterLab's actual
  `IMarkdownParser`, with and without the change, and compared with marks
  stripped (`render-guard.ts`). marked deviates from CommonMark in a few
  corner cases, so this check makes the guarantee hold for the parser the
  user really has. When both versions are at most 20,000 characters
  (`WHOLE_DOCUMENT_LIMIT`) the whole documents are compared, because marked
  resolves some constructs from context such as a later link definition.
  Above that, each changed block of the render view is rendered on its own,
  with the indentation it was written with and the link definitions of the
  document in front of it. In both cases the edit is refused when the
  number of blocks differs, which is checked first and needs no parser. In
  the windowed case it is also refused when more than 32 blocks changed
  (`MAX_WINDOWED_BLOCKS`) or when the definitions differ. Without a markdown
  parser the verdict is `unchecked` and the edit proceeds, since the core
  already proves equivalence for CommonMark, and a parser that throws
  refuses the edit. The one step that skips the comparison is the deletion
  of an orphaned note, which removes text on purpose and is verified by the
  core against the document with that definition removed.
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

### Shared state and who owns it

The analysis cache is injected. `createLive` in `extension-parts.ts` builds
one `AnalysisCache` (`analysis.ts`) inside `RenderedHosts`, the renderer,
the segment capture, the panel listing and the pipeline all read it through
`hosts.analyses`, and `activate`'s disposal clears it. It is bounded by
entry count and by total source length, and it remembers a small set of
texts that failed to analyze so that a hostile source is not parsed again
on every render. The one module singleton is `floatingLayer` in
`floating-layer.ts`, a counter of open editors that the tooltip reads to
stay hidden while a popover is open, which is why it is a plain import of
`tooltip.ts` and `popover-flow.ts` and not a constructor argument.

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
