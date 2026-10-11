import { Token } from '@lumino/coreutils';
import type { IDisposable } from '@lumino/disposable';
import type { ISignal } from '@lumino/signaling';
import type { Widget } from '@lumino/widgets';
import type { ChangeKind, IPaletteEntry } from './core';

/** A color offered by the extension. Names follow `[a-z][a-z0-9-]*`. */
export type IHighlightColor = IPaletteEntry;

/** A highlight as listed for a document. */
export interface IHighlightInfo {
  /** Document path relative to the server root. */
  readonly path: string;
  /** Position of the containing source, 0 for files, cell index for notebooks. */
  readonly sourceIndex: number;
  /** Position of the highlight inside its source, in document order. */
  readonly index: number;
  /** Visible text with whitespace collapsed. */
  readonly text: string;
  /** Highlighted content as markdown, inline formatting included. */
  readonly markdown: string;
  /** Resolved color name (the default color for `==text==`). */
  readonly color: string;
  /** Note markdown, or null when the highlight has no note. */
  readonly note: string | null;
  /** True when the highlight references a note that has no definition. */
  readonly noteMissing: boolean;
}

/**
 * Emitted once per highlight touched by an edit made through this
 * extension, after the edit is in the document. It reuses the planner's
 * change kinds but not its raw fields, which describe the markup as written
 * (no color for `==text==`, a footnote identifier as note), so the values
 * below are what a reader of the document would see.
 */
export interface IHighlightChange {
  /**
   * `added` for a new highlight, `removed` for a deleted one, `recolored`
   * when only the color changed, `note-set` when a note was created or its
   * text replaced, `note-removed` when the highlight lost its note.
   */
  readonly kind: ChangeKind;
  /** Document path relative to the server root. */
  readonly path: string;
  /** Visible text of the highlight, with whitespace collapsed. */
  readonly text: string;
  /**
   * Resolved color name of the highlight, always set: the default color
   * for `==text==`, the new color for `recolored`, the last color for
   * `removed`.
   */
  readonly color: string;
  /**
   * Markdown of the note the highlight carries after the change, or null
   * when it has none, when the note was removed, or when the highlight
   * itself was removed. A highlight created or recolored together with its
   * note is a single `added` or `recolored` event that already has it.
   */
  readonly note: string | null;
}

/** What the current selection or right clicked highlight refers to. */
export interface IHighlightSelection {
  readonly path: string;
  /** Selected text as the reader sees it. */
  readonly text: string;
  /** Highlights touched by the selection. */
  readonly highlights: readonly IHighlightInfo[];
}

/** A command added to the Highlight context submenu. */
export interface IHighlightMenuAction {
  /** Id of a command registered by the caller. */
  readonly command: string;
  /**
   * Actions follow the built in items, lower ranks first. Values below 100
   * are treated as 100, and ties keep the order of registration.
   */
  readonly rank?: number;
  /** Optional arguments passed to the command. */
  readonly args?: Record<string, string | number | boolean>;
}

/**
 * Public API of jupyterlab-highlight for other extensions.
 *
 * Contract. Methods never throw for unknown widgets, they return empty
 * results. Disposables returned by `add*` methods undo exactly that
 * addition. Signals fire only for edits made through this extension, not
 * for edits typed by hand.
 */
export interface IHighlightRegistry {
  /** Effective palette: user settings followed by colors added at runtime. */
  readonly palette: readonly IHighlightColor[];
  /** Name of the color used for `==text==`. */
  readonly defaultColor: string;
  /** Fires when the palette or the default color changes. */
  readonly paletteChanged: ISignal<
    IHighlightRegistry,
    readonly IHighlightColor[]
  >;
  /** Fires after a highlight or note is added, changed or removed. */
  readonly changed: ISignal<IHighlightRegistry, IHighlightChange>;
  /**
   * Add a color. Ignored with a console warning when the color is invalid
   * or its name is taken, including by a color from the settings.
   */
  addColor(color: IHighlightColor): IDisposable;
  /** Add an item to the Highlight context submenu. */
  addMenuAction(action: IHighlightMenuAction): IDisposable;
  /** The selection captured for the open context menu, or the current one. */
  currentSelection(): IHighlightSelection | null;
  /** Highlights of a markdown document or notebook widget, in order. */
  highlightsOf(widget: Widget): readonly IHighlightInfo[];
}

export const IHighlightRegistry = new Token<IHighlightRegistry>(
  'jupyterlab-highlight:IHighlightRegistry',
  'Highlights and notes in markdown: palette, menu actions and change events.'
);
