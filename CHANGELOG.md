# Changelog

All notable changes to this project are documented in this file. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Highlight selected text in rendered markdown files and notebook markdown cells, stored as `==text==` and `==name:text==` in the source.
- Highlights that cross bold, italics, inline code, links, list items, headings, blockquotes and table cells, with every edit verified before it is applied and refused with a message when it could change the surrounding markdown.
- Notes stored as standard markdown footnotes, with orphaned references and definitions kept visible and reported.
- Context submenu, commands, command palette entries and the shortcuts `Alt H`, `Alt N`, `Alt Shift H` and `Alt Shift N`, which are `Ctrl H`, `Ctrl N`, `Ctrl Shift H` and `Ctrl Shift N` on macOS.
- Note tooltip and note popover, rendered through the sanitizing markdown renderer of JupyterLab.
- Highlights panel in the sidebar with color filters, jump to highlight, inline note editing and export of a study sheet to the clipboard or to a markdown file. The command Show Highlights Panel only shows the panel and never hides it, and keeps the command id `jupyterlab-highlight:toggle-panel`.
- Settings for the palette, default color, note label prefix, saving after edits, removal confirmation, context menu and tooltip delay.
- Palette entries with an optional underline pattern next to the color, used by four of the five default colors.
- Public `IHighlightRegistry` token for adding colors and menu actions, reading the selection and the highlights of a widget, and listening to changes. Each `IHighlightChange` carries the resolved color and the note after the change.
- Links inside a note are listed as real links in the popover and the panel, and the panel marks a row whose reference has no definition with Note missing.
- Support for JupyterLab 4.0 to 4.6 and Python 3.9 to 3.14.

### Changed

- Escape or Cancel on a changed note draft asks Discard your changes with Keep editing and Discard, in the popover and in the inline editor of the panel, and a second Escape keeps editing. Clicking elsewhere never discards a draft or steals focus.
- Save and Cancel are disabled in the popover while a save runs, and in mark mode the chosen color is staged until Save and applied together with the note as one undo step.
- Saving a study sheet always asks Replace existing file when the target exists, with Cancel as the default button, and Replace, Remove highlight and Delete note dialogs default to Cancel.
- The export uses the single term study sheet, recognizes its own sheets by a marker line that does not depend on the interface language, and writes `<name>-<ext>-highlights.md` when `<name>-highlights.md` is a file the extension did not write.
- The setting `confirmRemoveWithNote` now describes deleting a note alone or together with its highlight, and the underline pattern choices of the palette schema are listed with `oneOf` titles.
- Panel rows keep stable keys when highlights above them change or a cell is inserted, they are matched by source, text and note so repeated texts stay apart, and their buttons are named after the highlight text, color and cell.
- Alt N and Add Note on a selection that touches exactly one highlight edit the note of that highlight instead of starting a second one.
- The note popover and the inline editor of the panel lock their field, swatches and buttons while a save runs, and a save that arrives after the document changed is applied to the same highlight when its text still matches and is refused with a notice otherwise.
- A palette entry that the sanitizer drops now raises one warning notification with the number of ignored entries, and the settings schema checks the color fields with the same hex and `rgb()` forms.
- A highlight that contains a link is focusable and announced as a group, and the link still opens on click.
- The study sheet and its warning name the sections that were too large to analyze, as the document for a file and as cell numbers for a notebook.

### Fixed

- Notebook cells with `editable: false` metadata and read only documents are never edited and refuse with a message.
- Applying and then removing a highlight returns the original bytes even when lines end in trailing spaces.
- Notes can no longer add footnote definitions of their own, including through ordered list prefixes.
- Saving a new highlight with an empty note creates a plain highlight, and a selection over several cells skips cells that cannot or need not change instead of failing as a whole.
- Errors other than a missing file while checking whether the export target exists are reported instead of being treated as absent, and a double click no longer opens two dialogs.
- Sources over 50,000 characters, nested more than 100 containers deep on one line, or holding more delimiters, tags, backticks or lazy lines than the cost model allows, are rendered as stock markdown and reported in the panel and the study sheet instead of freezing the page.
- A note editor whose highlight moved because of an edit above it stays on its own highlight, and a save onto a repeated text is refused instead of landing on a neighbour.
- Orphan definitions render as text and are kept in the file, and the text of inline script, style and template elements can no longer be highlighted.
- Editing a note never splits an emoji or another character made of two UTF-16 units.
- Bare links such as `http://a.com/?x=YWJj==&y=ZGVm==` are left alone instead of being read as a highlight, and a highlight around code that contains backslashes or character references stays intact.
- Deleting a note removes every copy of a duplicated footnote definition.
- Selections in raw HTML are refused with a message that says to edit the source.

[Unreleased]: https://github.com/brian-rey-development/jupyterlab-highlight/commits/main
