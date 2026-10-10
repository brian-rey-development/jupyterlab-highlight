# Changelog

All notable changes to this project are documented in this file. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Highlight selected text in rendered markdown files and notebook markdown cells, stored as `==text==` and `==name:text==` in the source.
- Highlights that cross bold, italics, inline code, links, list items, headings, blockquotes and table cells, with every edit verified before it is applied and refused with a message when it could change the surrounding markdown.
- Notes stored as standard markdown footnotes, with orphaned references and definitions kept visible and reported.
- Context submenu, commands, command palette entries and the shortcuts `Alt H`, `Alt N`, `Alt Shift H` and `Alt Shift N`.
- Note tooltip and note popover, rendered through the sanitizing markdown renderer of JupyterLab.
- Highlight panel in the sidebar with color filters, jump to highlight, inline note editing and export of a study sheet to the clipboard or to a markdown file.
- Settings for the palette, default color, note label prefix, saving after edits, removal confirmation, context menu and tooltip delay.
- Palette entries with an optional underline pattern next to the color, used by four of the five default colors.
- Public `IHighlightRegistry` token for adding colors and menu actions, reading the selection and listening to changes.
- Support for JupyterLab 4.0 to 4.6 and Python 3.9 to 3.14.

[Unreleased]: https://github.com/OWNER/jupyterlab-highlight/commits/main
