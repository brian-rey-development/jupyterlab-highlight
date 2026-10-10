# Progress notes

Working notes to resume development. Delete this file before the first
release.

Last updated 2026-10-09.

## Where things stand

| Area | State |
| ---- | ----- |
| Scaffold (official template v4.6.5, pnpm, vitest, hatch, Python 3.9 floor) | Done, committed |
| Design docs (`docs/adr/0001`, `docs/adr/0002`, `docs/architecture.md`) | Done, committed |
| Pure core (`src/core`) and DOM mapping (`src/dom`) | Done, committed, fully tested |
| JupyterLab layer (`src/lab`, `src/tokens.ts`) | About 40 percent written, **uncommitted**, never compiled yet |
| Settings schema, CSS, plugin wiring, `src/index.ts` | Not started (`src/index.ts` is still the template placeholder) |
| Galata browser tests, screenshots | Not started |
| Wheel and sdist, install checks on JupyterLab 4.0 and 4.6 | Not started |
| README, CONTRIBUTING, CHANGELOG, RELEASE, CI, pre-commit | Template versions only, still mention `jlpm` and jupyter-releaser |

Six commits so far, all conventional, authored with the global git identity.

## Verified so far

```bash
pnpm install          # pnpm 10, node-linker=hoisted (see .npmrc)
pnpm test             # vitest run --coverage
pnpm exec tsc --noEmit -p tsconfig.test.json   # fails only on the template src/index.ts
pnpm exec eslint src  # clean for src/core and src/dom
```

- 336 unit and property tests pass. Coverage of `src/core` and `src/dom` is
  96 percent of lines and 89 percent of branches (thresholds in
  `vitest.config.mts`).
- Stress run with `PROPERTY_RUNS=10000 pnpm vitest run src/core/__tests__/property.spec.ts`
  passed.
- On generated ordinary prose, 0 percent of random selections are refused.
  On deliberately adversarial markdown about 15 percent are refused, all for
  genuinely unsafe placements.

## Owner acceptance criteria (bold and inline formatting)

Covered by `src/core/__tests__/acceptance.spec.ts` (table driven, renders
with marked 4 as in JupyterLab 4.0 and marked 17 as in JupyterLab 4.6 and
compares HTML with marks stripped).

- Selecting only bold text, part of it, or a phrase that starts or ends
  inside bold, italics, inline code, links, nested emphasis, list items,
  headings, blockquotes and table cells highlights with balanced markdown.
- Apply then remove returns the original bytes, also when the selection
  started or ended inside formatting. Partial selections remove the whole
  touched highlight. Recolor keeps formatting intact.
- Marker placement never changes emphasis parsing. The proof combines a
  CommonMark structure check with a simulation of CommonMark's emphasis
  algorithm (`src/core/flanking.ts`) under every reading of characters
  parsers disagree on (`~`, symbols and emoji, backslash before a break).
- **Still to do** for these criteria are the Galata browser tests in the
  `.md` preview and in rendered notebook cells, using the owner's sample
  text (it is at the top of the acceptance spec).

## Key design decisions (details in `docs/`)

- **Notes** are footnotes, `==text==[^hl-1]` plus `[^hl-1]: note` at the
  end of the file or cell. Orphans are escaped so they stay visible and are
  listed in the panel.
- **Rendering** replaces the `text/markdown` renderer factory with a
  `RenderedMarkdown` subclass that rewrites `==` into `<mark class>` tags
  before the stock pipeline. The sanitizer allows `mark` and `class` (it
  strips `data-*`), and it still runs.
- **Mapping** aligns rendered DOM text with the analysis' visible tokens
  using a Myers diff. No text search.
- **Planning** applies each candidate edit, parses again and accepts it only
  if structure, emphasis pairing and highlight set are as expected.
  Candidates are the exact selection, the selection lifted out of formatting
  it fully covers, and word widened versions of both.
- **Runtime safety net** (in `src/lab/actions.ts`) renders the changed top
  level blocks with JupyterLab's real `IMarkdownParser` before and after and
  refuses on any difference.

## Uncommitted lab files and what they do

| File | Purpose | Notes |
| ---- | ------- | ----- |
| `src/tokens.ts` | Public `IHighlightRegistry` token and types | Complete draft |
| `src/lab/constants.ts` | Command ids, class names, plugin ids | Complete draft |
| `src/lab/settings.ts` | Reads and validates settings | Needs the schema |
| `src/lab/styles.ts` | The single `<style>` element for the palette | Complete draft |
| `src/lab/renderer.ts` | Renderer subclass, factory swap, per host state | Decorator for aria and tabindex not written yet |
| `src/lab/messages.ts` | Translated message per failure reason | Complete draft |
| `src/lab/sources.ts` | Adapters for the markdown viewer and notebook cells | `refresh()` uses `viewer.update()` and `cell.update()` to skip the 1 s render debounce |
| `src/lab/selection.ts` | DOM selection or clicked mark to source segments | Complete draft |
| `src/lab/actions.ts` | Runs plans, parser check, transactional apply, save, events | Complete draft |

Run `pnpm exec tsc --noEmit` first when resuming; none of these files has
been type checked against the JupyterLab packages yet.

## Remaining work, in order

1. **Lab layer**
   - `interactions.ts`. Per tracked widget listeners (scoped to the widget
     node, removed on dispose) for `contextmenu` (capture the selection for
     the menu), click and Enter or Space on a mark (open the popover),
     hover and focus on a mark with a note (tooltip).
   - `popover.ts`. Note editor (textarea, color swatches with aria labels,
     save with Accel Enter, delete, Escape closes and returns focus). Also a
     pending mode anchored to a fresh selection that calls
     `highlightWithNote` on save, so cancelling changes nothing.
   - `tooltip.ts`. Renders the note through
     `rendermime.createRenderer('text/markdown')` with `trusted: false`.
   - `registry.ts`. Implements `IHighlightRegistry` (palette plus added
     colors, menu actions, `changed` signal, `currentSelection`,
     `highlightsOf`).
   - `commands.ts` and `menu.ts`. Commands with the ids in `constants.ts`,
     palette entries, context submenu "Highlight" on rendered markdown in
     viewers and markdown cells. "Remove highlight" only when the selection
     or clicked mark touches a highlight.
   - `panel.tsx`. React sidebar listing highlights of the active document
     (all markdown cells in order for notebooks), color filter chips,
     click to jump (`adapter.reveal` then focus and flash the mark), inline
     note editing, orphan list with delete, export buttons.
   - `export.ts`. Study sheet via `studySheet` from the core, copy with
     `Clipboard.copyToSystem`, save as `<name>-highlights.md` next to the
     document and open it.
   - `plugin.ts` and `src/index.ts`. Two plugins, `jupyterlab-highlight:plugin`
     (provides the token) and `jupyterlab-highlight:panel`. All state lives
     in an object created by `activate`; keep a `WeakMap<app, extension>`
     inside a plugin factory so `deactivate` can dispose everything.
2. **`schema/plugin.json`**. Properties `palette`, `defaultColor`,
   `notePrefix`, `saveAfterEdit`, `confirmRemoveWithNote`, `contextMenu`,
   `tooltipDelay`, plus `jupyter.lab.shortcuts`. Shortcuts checked free in
   JupyterLab 4.6.4 are `Alt H` (highlight), `Alt N` (note),
   `Alt Shift H` (remove), `Alt Shift N` (panel). Use selectors
   `.jp-MarkdownViewer` and `.jp-Notebook.jp-mod-commandMode`. Recheck
   against 4.0. Add `jupyter.lab.internationalization`.
3. **`style/base.css`**. Uses the custom properties written by
   `paletteStylesheet` (`--jp-hl-background`, `--jp-hl-line`,
   `--jp-hl-line-style`), note indicator via `::after` (no text nodes),
   visible focus ring, popover, tooltip, panel, swatches. Light and dark via
   `body[data-jp-theme-light='false']`.
4. **Build**. `pnpm build`, then `jupyter-builder develop . --overwrite`
   inside `.venv`. Check the bundle includes the micromark packages.
5. **Galata tests** in `ui-tests` (pnpm, galata, playwright). Context menu,
   highlight across bold with the owner's sample in a `.md` preview and in
   a notebook cell, note popover, tooltip, panel jump and export, partial
   remove, round trip, keyboard shortcuts. Capture README screenshots with
   Playwright.
6. **Packaging and compatibility**. `uv build` (or `python -m build`) for
   wheel and sdist into `dist/`. Fresh venvs with the wheel for the lowest
   (try `jupyterlab==4.0.0` on Python 3.9, fall back to 4.0.13 if its
   dependencies no longer resolve, and say so) and the latest (4.6.4 on
   Python 3.13). `jupyter labextension list` must show OK without a
   compatibility warning. Run the e2e suite against both installs. Galata
   5.6 may not drive JupyterLab 4.0, in which case pin galata 5.0.x there.
7. **Repo hygiene**. README (screenshots, syntax, settings, public API,
   compatibility table), CONTRIBUTING and RELEASE rewritten for pnpm and uv,
   CHANGELOG, pre-commit (eslint, prettier, ruff), GitHub Actions (build,
   test matrix over JupyterLab and Python versions and OS, tag triggered
   release with PyPI trusted publishing and an `NPM_TOKEN` secret, all
   documented). Replace or drop the jupyter-releaser workflows from the
   template. Keep `.copier-answers.yml`.
8. **Final checks**. Prose rules on docs and code comments (no em dashes, no
   colons in prose sentences or headings), the attribution grep from the
   original brief over files and `git log`, nothing pushed or published.

## Environment notes

- `.venv` (created with uv, Python 3.13) holds `jupyterlab==4.6.4`,
  `jupyter-builder`, `build` and `hatch`. Use `.venv/bin/jupyter`.
- pnpm resolves `@jupyterlab/*` to 4.5.11 because the npm `latest` tag
  points there (4.5.11 was published after 4.6.4). Types are compatible and
  the host provides the real modules at runtime.
- `jupyter-builder` needs Python 3.10, so `pyproject.toml` only requires it
  on 3.10 and newer. The sdist ships the prebuilt labextension, so building
  from it on 3.9 never needs the builder.
- Package names `jupyterlab_highlight` (PyPI) and `jupyterlab-highlight`
  (npm) were both free on 2026-10-09 (HTTP 404 from both registries).
- The prototype this replaces is read only and lives outside this repo.

## Owner constraints to keep in mind

- pnpm only for JavaScript, uv for Python, local installs only.
- Commit locally with conventional commits. No remote, no push, no publish
  to npm, PyPI or TestPyPI.
- No tool attribution anywhere in files or commit messages.
- TypeScript strict without `any`, functions of at most about 20 lines
  (eslint warns above 25 including the signature), named constants, zero
  comments unless the why is not obvious.
- License BSD-3-Clause with the git author as copyright holder, author
  metadata and repository URL placeholders (`OWNER`) are owner decisions
  to confirm before release.
