# ADR 0002. How highlights get into rendered markdown

| Field  | Value      |
| ------ | ---------- |
| Status | Accepted   |
| Date   | 2026-10-09 |

## Context

`==text==` must render as a highlight in notebook markdown cells, in the
markdown viewer for `.md` files and in markdown outputs, without a flash of
unhighlighted text, across inline formatting, without touching code, math or
raw HTML, and without weakening JupyterLab's HTML sanitizer.

JupyterLab 4 renders markdown like this (`renderMarkdown` in
`@jupyterlab/rendermime`)

1. `removeMath` replaces math with placeholders.
2. The `IMarkdownParser` (marked, provided by
   `@jupyterlab/markedparser-extension`) turns the rest into HTML.
3. Math is put back, the HTML is sanitized unless the model is trusted, and
   assigned to the host element. Headings get anchors, math is typeset.

Both `MarkdownCell` and `MarkdownViewer` obtain their renderer with
`rendermime.createRenderer('text/markdown')`.

## Options considered

| Option                                                                                                                                     | Verdict                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page wide `MutationObserver` that rewrites text nodes (the prototype)                                                                      | Rejected. Scans the whole page, runs after paint (visible flash), only sees single text nodes so it cannot cross `**bold**`, and mutates DOM it does not own.                                                                 |
| Replace the `IMarkdownParser` provider                                                                                                     | Rejected. The token has a single provider, so this means disabling `@jupyterlab/markedparser-extension:plugin`, losing its mermaid and code highlighting support and conflicting with any other extension that does the same. |
| Register a marked extension with `marked.use`                                                                                              | Not available. The marked instance is private to the parser plugin in every 4.x release and no registration API is exposed.                                                                                                   |
| Post process the rendered DOM inside a renderer subclass                                                                                   | Rejected. Rendering awaits URL resolution, so a paint can happen before the post processing, and the DOM again only offers text nodes.                                                                                        |
| Replace the `text/markdown` renderer factory with a `RenderedMarkdown` subclass that rewrites the source before calling the stock pipeline | **Chosen.**                                                                                                                                                                                                                   |

## Decision

The extension registers a renderer factory for `text/markdown` on the
global `IRenderMimeRegistry` (keeping the default rank) whose renderer
extends `RenderedMarkdown`. Before delegating to `super.render`, it

1. parses the source once with the core analyzer (micromark with GFM, plus a
   port of JupyterLab's own math detection),
2. replaces each opening marker with `<mark class="jp-hl ...">` and each
   closing marker with `</mark>`, removes note references and the
   definitions they point to, and escapes orphaned definitions,
3. hands the rewritten markdown to the unchanged JupyterLab pipeline.

Why this works

- Inline HTML is part of CommonMark, so marked keeps parsing markdown inside
  `<mark>` and highlights cross bold, links and code spans naturally.
- The marks are in the HTML from the first paint. No flash, no scanning.
- `mark` and `class` are allowed by JupyterLab's sanitizer, and the
  sanitizer still runs exactly as before. Nothing is ever marked trusted.
- Code spans, fenced code, math and raw HTML are atoms in the analysis, so
  no tag is ever inserted inside them.
- Color names are restricted to `[a-z0-9-]`, so class attributes need no
  escaping.

After rendering, the renderer links each `<mark>` element to its highlight
(document order, verified by text) and adds `tabindex`, `role` and an
accessible label. That only touches elements the renderer itself created.

## Consequences

- Notebooks opened before the extension activates keep the stock renderer.
  This does not happen in practice because plugins activate before documents
  are restored.
- Extensions that replace markdown cell rendering wholesale (for example
  jupyterlab-myst) bypass this renderer. Highlights then show as raw
  `==text==`, which is harmless.
- On deactivation the previous factory is restored.
