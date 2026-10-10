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
core is covered by unit and property tests, the lab layer by Galata tests in
a real browser.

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

### Rendering

`renderSource(analysis)` turns markers into `<mark>` tags for JupyterLab's
own markdown pipeline (ADR 0002). Tags are inserted at the same offsets the
markers occupy and are punctuation for emphasis purposes, exactly like `=`,
so the proofs above carry over to the rendered output.

## The lab layer

| Module                     | Role                                                                                                                                   |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `renderer.ts`              | `RenderedMarkdown` subclass and factory swap, links `<mark>` elements to highlights, accessibility attributes                          |
| `sources.ts`               | Adapters for a markdown file (viewer) and notebook markdown cells, each exposing the current source and a transactional `apply(edits)` |
| `selection.ts`             | Captures the DOM selection on right click or shortcut and maps it through the core, per rendered host                                  |
| `actions.ts`               | Runs a plan against a source, refusing when the document changed since it was rendered, then re-renders immediately                    |
| `commands.ts`, `menu.ts`   | Command ids, palette entries, context submenu, keyboard shortcuts                                                                      |
| `popover.ts`, `tooltip.ts` | Note editor and hover tooltip, notes rendered through the sanitizing markdown renderer                                                 |
| `panel.tsx`                | Sidebar listing highlights of the active document                                                                                      |
| `registry.ts`              | Implementation of the public `IHighlightRegistry` token                                                                                |
| `styles.ts`                | One `<style>` element generated from the palette setting                                                                               |

### Safety nets in the lab layer

- Before applying a plan the touched blocks are rendered with JupyterLab's
  actual `IMarkdownParser`, with and without the change, and compared with
  marks stripped. marked deviates from CommonMark in a few corner cases, so
  this check makes the guarantee hold for the parser the user really has.
- The source captured with the selection must still match the document when
  the command runs, otherwise the action is refused.
- Edits go through `sharedModel.updateSource` inside one transaction, so
  they reach the undo history and jupyter-collaboration as a single change.
  The Yjs undo manager merges changes made within a 500 ms capture window,
  so an undo can also revert an edit made just before or after the
  highlight, and an edit made after a longer pause is undone on its own.

## Lifecycle

All state lives in objects created by the plugin's `activate` function.
Listeners, signals, commands, menu items, styles and the renderer factory
are registered through one disposable set that `deactivate` disposes. The
documented global side effects are one `<style>` element in `document.head`
and the note tooltip and popover nodes attached to `document.body` while
visible.
