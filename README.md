# jupyterlab-highlight

[![Build](https://github.com/brian-rey-development/jupyterlab-highlight/actions/workflows/build.yml/badge.svg)](https://github.com/brian-rey-development/jupyterlab-highlight/actions/workflows/build.yml)
[![PyPI](https://img.shields.io/pypi/v/jupyterlab_highlight.svg)](https://pypi.org/project/jupyterlab_highlight/)
[![npm](https://img.shields.io/npm/v/jupyterlab-highlight.svg)](https://www.npmjs.com/package/jupyterlab-highlight)

Highlight text in color and attach notes to it, directly in rendered markdown files and in the markdown cells of notebooks. A highlight is stored in the document as `==text==`, so the study marks travel with the file, show up in diffs and survive copying, committing and opening the file on another machine.

![A markdown file with highlights in five colors and a note tooltip](docs/screenshots/preview-overview.png)

## What it does

Select text in a rendered markdown preview or in a rendered notebook markdown cell, then pick a color from the context menu or press a shortcut. The extension finds the matching place in the markdown source, wraps it in `==` markers and re-renders. A selection that lies in raw HTML, in a code block or only in math is refused with a message, while a selection that crosses bold, italics, inline code, links, list items, headings, blockquotes or table cells is handled, and every edit is verified before it is applied. If the markers could change how the surrounding markdown is read, the action is refused with a message and the document stays untouched. Applying a highlight and then removing it returns the original text byte for byte, even when lines end in trailing spaces. When a selection spans several notebook cells, cells that cannot change or need no change are skipped and the rest are edited, and the action is refused with a precise message when nothing can be applied. For a markdown file the extension saves after each change unless `saveAfterEdit` is turned off, while a notebook is only modified in memory and stays unsaved until you save it yourself.

A highlight can carry a note, written in markdown, which appears as a tooltip on hover or focus and can be edited in a small popover. A side panel called Highlights lists every highlight of the active document, lets you filter by color, jump to a highlight, edit its note, and export all of it as a study sheet. A note that contains web or mail links shows them as a separate list of real links below the note, in the popover and in the panel, and the tooltip shows the note as sanitized markdown.

Three kinds of source are never edited. A notebook cell whose metadata says `editable: false`, which is how nbgrader marks locked cells, refuses every action with a message, a document opened read only refuses too, and a source that is too costly to analyze is shown as stock markdown without highlights, because analyzing it would stall the page. A source is too costly when it is longer than 50,000 characters, when it nests more than 100 containers (lists inside lists inside quotes) on one line, or when it holds far more delimiters, tags, backticks or lazy continuation lines than a real note ever does, with limits per paragraph and per document that are listed in [the architecture notes](docs/architecture.md#analysis-limit). The panel and the study sheet list such sources with a warning, so a missing highlight is never silent.

Some content is not text and is handled on purpose. A definition without a highlight, such as `[^hl-1]: lost`, is kept in the file untouched and renders as ordinary text instead of vanishing. A hard line break, an image and a task list checkbox carry no text, so a marker is never placed on them and a selection whose end lands on an image or a checkbox is refused with a message instead of guessed at, while a selection that merely contains one is fine. The text of inline `script`, `style` and `template` elements is not visible, so it cannot be highlighted either.

The palette is configurable, and each palette entry can carry an underline pattern next to its color. Four of the five default colors use one (solid, dashed, wavy and dotted), while the default yellow, labeled Key idea, has the pattern `none` and is told apart by color and by its label in the menu, the tooltip and the panel. Give every entry a distinct pattern in the `palette` setting when color vision matters for your readers.

## Syntax

```markdown
The model is ==stateless== by design.

==green:A token== is the unit a language model reads.

The model is ==stateless==[^hl-1] by design.

[^hl-1]: It keeps no memory between calls.
```

`==text==` uses the default color. `==name:text==` uses the palette color called `name`, where the name is lowercase, may contain digits and hyphens, and is followed directly by the text. A highlight can contain inline formatting such as `==a **bold** word==`, but it never starts inside a formatting span and ends outside it, which keeps the markdown well formed.

A note is a standard markdown footnote. The reference follows the closing marker, and the definition sits at the end of the file or of the notebook cell. Because it is plain footnote syntax, GitHub and most other viewers already show the note as a numbered footnote, and the document stays readable without this extension. Text that only looks like a highlight is left alone, which covers bare links such as `http://a.com/?x=YWJj==&y=ZGVm==` and code that contains backslashes or character references. A note can never add footnote definitions of its own, so text in a note that looks like `[^x]: ...`, including an ordered list prefix, is neutralized when the note is written. A reference whose definition is missing gets a small marker after the highlight titled Note missing, and the panel shows the same badge on its row. A definition whose highlight was deleted by hand is kept visible and listed in the panel as an orphan so that no note is lost silently, and when the same label is defined more than once, deleting the note removes every copy of the definition. Notes are edited without ever splitting an emoji or another character that takes two UTF-16 units. The reasoning behind this format is recorded in [ADR 0001](docs/adr/0001-note-storage.md).

## Using it

### Context menu

Right click a selection in a rendered markdown file or markdown cell and open the Highlight submenu to choose a color, add a note or remove the highlight. Remove only appears when the selection touches a highlight, and removing a highlight that has a note asks for confirmation unless that is turned off in the settings. Every destructive dialog, which is Remove highlight and note, Delete note and Replace existing file, has Cancel as its default button, so pressing Enter never destroys anything. In a notebook the first two add that you can undo the change in the editor, because a markdown file has no undo history. The submenu can be hidden with the `contextMenu` setting, in which case the commands stay available from the command palette and the shortcuts.

![The Highlight context submenu](docs/screenshots/context-menu.png)

### Keyboard shortcuts

| Windows and Linux | macOS          | Command                   | Where                                      |
| ----------------- | -------------- | ------------------------- | ------------------------------------------ |
| `Alt H`           | `Ctrl H`       | Highlight the selection   | Markdown preview, notebook in command mode |
| `Alt N`           | `Ctrl N`       | Add or edit a note        | Markdown preview, notebook in command mode |
| `Alt Shift H`     | `Ctrl Shift H` | Remove the highlight      | Markdown preview, notebook in command mode |
| `Alt Shift N`     | `Ctrl Shift N` | Show the Highlights panel | Markdown preview, notebook in command mode |

`Alt H` (`Ctrl H` on macOS) applies the default color from the settings, whereas `Alt N` on a selection that touches exactly one highlight edits the note of that highlight, even when only some of its words are selected, and `Alt N` on a selection without a highlight opens the note popover with the color swatches, so one keystroke picks the color and writes the note together. Nothing is written until Save, the chosen color is held back until then, and the color and the note reach the document as one undo step. Saving with an empty note creates a plain highlight without a footnote. `Alt Shift N` and the command Show Highlights Panel only show the panel and never hide it, so close the panel from its sidebar tab. The command id is still `jupyterlab-highlight:toggle-panel`, so existing key bindings keep working. Shortcuts can be changed under Settings, Advanced Settings Editor, Keyboard Shortcuts. Inside the note popover, `Ctrl Enter` (`Cmd Enter` on macOS) saves and `Escape` closes it and returns focus to the highlight. When the draft differs from what is stored, `Escape` and the Cancel button first ask Discard your changes with the buttons Keep editing and Discard, and pressing `Escape` a second time answers Keep editing, so a draft is only lost by an explicit choice. Clicking elsewhere on the page never discards a draft and never pulls focus away from where you clicked, and while a save is running the buttons, the color swatches and the note field are locked and a Saving status is announced, so that a double click cannot write twice and nothing typed is lost. If the document changed under an open editor, the save is applied to the same highlight when it still has the same text, and is otherwise refused with a notice that stays until you edit the draft.

On macOS the same commands use `Ctrl` instead of `Alt`, because Option combined with a letter types a special character in many keyboard layouts, and `Ctrl` with these letters is left free by JupyterLab and the browsers.

The whole workflow also works without a mouse. Enable caret browsing in the browser (F7 in Chrome and Firefox), move the caret with the arrow keys while holding Shift to select text in the rendered markdown, press `Alt H` to highlight it, and press `Alt N` to write a note. Every highlight is a focusable element, so `Tab` reaches it, `Enter` or `Space` opens its note editor and its note appears as a tooltip while it has keyboard focus. A highlight that contains a link is announced as a group instead of a button, and clicking the link follows it without opening the editor.

### Panel

The Highlights panel opens in the right sidebar. It lists the highlights of the active markdown file, or of all markdown cells of the active notebook in order, with color filter chips, the text, and the note. Clicking an entry scrolls to the highlight, flashes it and moves keyboard focus to it, notes can be edited inline, and orphaned notes are listed with a delete button. The inline editor follows the same rule as the popover, so `Escape` on a changed draft asks before discarding and a second `Escape` keeps editing. Rows keep their identity when highlights above them are added or removed or a cell is inserted, because each highlight is matched with the previous list by its source, its text and its note, so an open editor stays attached to its own highlight, and a highlight deleted while its editor is open stays listed with a notice and the draft until you discard it. A row whose reference has no definition shows a Note missing badge, and the buttons of a row are named after its highlight text, color and cell, so a screen reader announces which highlight a button acts on. The inline editor locks its field and buttons while a save is running, like the popover. Sources too costly to analyze are listed with a warning.

![The Highlights panel next to a notebook](docs/screenshots/panel.png)

### Export

The panel can copy a study sheet to the clipboard or save it next to the document as `<name>-highlights.md` and open it. The sheet is itself markdown that keeps the `==text==` syntax, so it renders in color inside JupyterLab and still reads well anywhere else.

Saving always asks Replace existing file when the target already exists, with Cancel as the default button, and a double click opens only one dialog. A sheet written by the extension carries a marker line that does not depend on the interface language, which is how the extension recognizes its own sheets. When `<name>-highlights.md` exists but is not the sheet of this document, for example a file you wrote yourself, the sheet goes to `<name>-<ext>-highlights.md` instead, so `lecture.md` and `lecture.ipynb` never fight over one file. Any error other than a missing file while checking whether the target exists is reported and stops the save, and it is never mistaken for an absent file. A source that is too long to analyze is skipped with a visible warning, and the sheet gets a note that counts the sections left out and names them, as the document for a file or as cell numbers for a notebook. The same text appears in a warning notification.

```markdown
# Highlights of lecture.ipynb

- ==It is stateless.== _(Key idea, cell 2)_

  It keeps no memory between calls.
```

## Settings

Open Settings, Settings Editor, Highlight. The same keys can be set in the JSON editor.

| Key                     | Type    | Default  | Meaning                                                                                                                                |
| ----------------------- | ------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `palette`               | array   | 5 colors | Colors with `name`, `label`, `color`, `darkColor` and `pattern`. Invalid entries are ignored with a warning.                           |
| `defaultColor`          | string  | `yellow` | Palette color used for `==text==` and when no color is chosen.                                                                         |
| `notePrefix`            | string  | `hl-`    | Prefix of the footnote labels that store notes, so `hl-` produces `[^hl-1]`. Up to 59 characters.                                      |
| `saveAfterEdit`         | boolean | `true`   | Save a markdown file right after a highlight or note changes. Notebooks are never saved.                                               |
| `confirmRemoveWithNote` | boolean | `true`   | Ask before deleting a note, alone or with its highlight.                                                                               |
| `contextMenu`           | boolean | `true`   | Show the Highlight submenu in the context menu of rendered markdown.                                                                   |
| `tooltipDelay`          | integer | `300`    | Milliseconds to wait before a note tooltip appears when the pointer rests on a highlight or keyboard focus reaches it, from 0 to 5000. |

The default palette is `yellow` (Key idea, no underline), `green` (Definition, solid), `blue` (Example, dashed), `pink` (Confusing, wavy) and `purple` (To review, dotted), each with a separate background for dark themes. Colors must be written as hex (`#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa`) or as `rgb()` and `rgba()`, which the settings schema checks, and anything else is dropped from the palette and reported once in a notification that gives the number of ignored entries. Setting titles and descriptions are translatable through the JupyterLab language packs, and so are the labels of the default palette, but labels you write into your own `palette` setting are shown as typed. The `pattern` is one of `none`, `solid`, `dashed`, `dotted`, `double` and `wavy`.

## Public API

Other extensions can require the `IHighlightRegistry` token, exported from `jupyterlab-highlight`, to add colors, add entries to the Highlight submenu, read the current selection and react to changes.

```ts
import {
  JupyterFrontEnd,
  JupyterFrontEndPlugin
} from '@jupyterlab/application';
import { IHighlightRegistry } from 'jupyterlab-highlight';

const plugin: JupyterFrontEndPlugin<void> = {
  id: 'my-extension:highlight-integration',
  autoStart: true,
  requires: [IHighlightRegistry],
  activate: (app: JupyterFrontEnd, registry: IHighlightRegistry) => {
    registry.addColor({
      name: 'orange',
      label: 'Exam question',
      color: '#ffe0b3',
      darkColor: '#664200',
      pattern: 'double'
    });
    registry.changed.connect((_, change) => {
      console.log(change.kind, change.path, change.text);
    });
  }
};

export default plugin;
```

Add `jupyterlab-highlight` to the `dependencies` of your extension so that TypeScript can resolve the token. The registry also exposes the effective `palette`, the `defaultColor`, the `paletteChanged` signal, `currentSelection()` for the selection or right clicked highlight, and `highlightsOf(widget)` for the highlights of a markdown viewer or notebook, in order. `changed` emits one `IHighlightChange` per highlight touched by an edit made through this extension, after the edit is in the document. Its `kind` is `added`, `removed`, `recolored`, `note-set` or `note-removed`, its `text` is the visible text of the highlight, its `color` is always the resolved color name (the default color for `==text==`, the new color for `recolored` and the last color for `removed`), and its `note` is the note markdown after the change, or null when there is none. Signals fire only for edits made through this extension and not for hand edits, methods never throw for unknown widgets and return empty results, and `add*` methods return a disposable that undoes exactly that addition. The full contract is in [`src/tokens.ts`](src/tokens.ts).

## Compatibility

| JupyterLab | Status                                                                                   |
| ---------- | ---------------------------------------------------------------------------------------- |
| 4.0        | Lowest supported, exercised in CI with 4.0.13 and Python 3.9                             |
| 4.1 to 4.5 | Exercised in CI with 4.1.8, 4.2.7, 4.3.8, 4.4.10 and 4.5.11 on Python 3.13               |
| 4.6        | Latest supported, exercised in CI with 4.6.4 and Python 3.13 on Linux, macOS and Windows |
| 3.x        | Not supported, the extension is a prebuilt JupyterLab 4 extension                        |

Python 3.9 to 3.14 are declared in the package metadata. JupyterLab 4.0 renders markdown with marked 4 and 4.6 with marked 17, and the extension is tested against both parsers.

## Install

```bash
pip install jupyterlab_highlight
```

or, with uv,

```bash
uv pip install jupyterlab_highlight
```

Node.js is not needed, because the package ships the compiled extension. To uninstall, run `pip uninstall jupyterlab_highlight`.

## Development

The JavaScript side uses [pnpm](https://pnpm.io) and the Python side uses [uv](https://docs.astral.sh/uv/).

```bash
git clone https://github.com/brian-rey-development/jupyterlab-highlight.git
cd jupyterlab-highlight
pnpm install
uv venv
uv pip install --editable ".[dev]"
source .venv/bin/activate
jupyter-builder develop . --overwrite
pnpm build
```

Run `pnpm watch` in one terminal and `jupyter lab` in another to rebuild on save. `pnpm test` runs the unit and property tests, and `pnpm lint:check` runs stylelint, prettier and eslint. The browser tests are described in [ui-tests/README.md](ui-tests/README.md). See [CONTRIBUTING.md](CONTRIBUTING.md) for the full workflow, [docs/architecture.md](docs/architecture.md) for how the pieces fit together and [RELEASE.md](RELEASE.md) for publishing.

## License

BSD 3-Clause, see [LICENSE](LICENSE).
