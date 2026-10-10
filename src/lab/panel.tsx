import type { TranslationBundle } from '@jupyterlab/translation';
import { editIcon, ReactWidget } from '@jupyterlab/ui-components';
import { ISignal, Signal } from '@lumino/signaling';
import React, { useState } from 'react';
import type { IPaletteEntry } from '../core';
import type { IHighlightInfo } from '../tokens';
import type { HighlightActions } from './actions';
import {
  Classes,
  FLASH_DURATION_MS,
  PANEL_ID,
  PANEL_REFRESH_MS
} from './constants';
import type { IExporter } from './export';
import { listHighlights } from './listing';
import { ISegment, textSegment } from './selection';
import type { IHighlightSettings } from './settings';
import type { IDocumentAdapter, IMarkdownSource } from './sources';

const MARK_SELECTOR = `mark.${Classes.mark}`;
const NOTE_ROWS = 3;
const NOTEBOOK_EXTENSION = '.ipynb';

export interface IPanelDeps {
  actions: HighlightActions;
  trans: TranslationBundle;
  settings(): IHighlightSettings;
  palette(): readonly IPaletteEntry[];
  paletteChanged: ISignal<unknown, readonly IPaletteEntry[]>;
  exporter: IExporter;
}

interface IOrphan {
  readonly sourceIndex: number;
  readonly identifier: string;
  readonly label: string;
  readonly markdown: string;
}

interface IPanelData {
  readonly adapter: IDocumentAdapter | null;
  readonly items: readonly IHighlightInfo[];
  readonly orphans: readonly IOrphan[];
}

const EMPTY_DATA: IPanelData = { adapter: null, items: [], orphans: [] };

function sourceAt(
  adapter: IDocumentAdapter,
  sourceIndex: number
): IMarkdownSource | null {
  return adapter.sources().find(source => source.index === sourceIndex) ?? null;
}

function segmentAt(
  adapter: IDocumentAdapter,
  sourceIndex: number
): ISegment | null {
  const source = sourceAt(adapter, sourceIndex);
  return source ? textSegment(source) : null;
}

function collect(
  adapter: IDocumentAdapter | null,
  defaultColor: string
): IPanelData {
  if (!adapter) {
    return EMPTY_DATA;
  }
  const orphans = adapter.sources().flatMap(source =>
    textSegment(source).analysis.orphans.map(def => ({
      sourceIndex: source.index,
      identifier: def.identifier,
      label: def.label,
      markdown: def.markdown
    }))
  );
  return { adapter, items: listHighlights(adapter, defaultColor), orphans };
}

function markAt(source: IMarkdownSource, index: number): HTMLElement | null {
  const host = source.host();
  const marks = host
    ? Array.from(host.querySelectorAll<HTMLElement>(MARK_SELECTOR))
    : [];
  return (
    marks.filter(mark => mark.closest(`.${Classes.rendered}`) === host)[
      index
    ] ?? null
  );
}

async function jumpTo(
  adapter: IDocumentAdapter,
  info: IHighlightInfo
): Promise<void> {
  const source = sourceAt(adapter, info.sourceIndex);
  if (!source) {
    return;
  }
  await adapter.reveal(source);
  const mark = markAt(source, info.index);
  if (!mark) {
    return;
  }
  mark.scrollIntoView({ block: 'center' });
  window.requestAnimationFrame(() => mark.focus({ preventScroll: true }));
  mark.classList.add(Classes.flash);
  window.setTimeout(
    () => mark.classList.remove(Classes.flash),
    FLASH_DURATION_MS
  );
}

async function saveNote(
  actions: HighlightActions,
  adapter: IDocumentAdapter,
  info: IHighlightInfo,
  note: string
): Promise<boolean> {
  const segment = segmentAt(adapter, info.sourceIndex);
  return segment ? actions.setNote(adapter, segment, info.index, note) : false;
}

async function removeHighlight(
  actions: HighlightActions,
  adapter: IDocumentAdapter,
  info: IHighlightInfo
): Promise<boolean> {
  const segment = segmentAt(adapter, info.sourceIndex);
  return segment ? actions.removeAt(adapter, segment, info.index) : false;
}

async function removeOrphan(
  actions: HighlightActions,
  adapter: IDocumentAdapter,
  orphan: IOrphan
): Promise<boolean> {
  const segment = segmentAt(adapter, orphan.sourceIndex);
  return segment
    ? actions.deleteDefinition(adapter, segment, orphan.identifier)
    : false;
}

interface IButtonSpec {
  readonly label: string;
  readonly disabled?: boolean;
  onClick(): void;
}

function ButtonRow({
  buttons
}: {
  buttons: readonly IButtonSpec[];
}): React.ReactElement {
  return (
    <div className={Classes.panelButtons}>
      {buttons.map(({ label, disabled, onClick }) => (
        <button key={label} type="button" disabled={disabled} onClick={onClick}>
          {label}
        </button>
      ))}
    </div>
  );
}

function isAccelEnter(event: React.KeyboardEvent): boolean {
  return event.key === 'Enter' && (event.ctrlKey || event.metaKey);
}

interface INoteEditorProps {
  readonly trans: TranslationBundle;
  readonly initial: string;
  onSave(note: string): Promise<boolean>;
  onClose(): void;
}

function useNoteDraft({ initial, onSave, onClose }: INoteEditorProps) {
  const [draft, setDraft] = useState(initial);
  const save = async (): Promise<void> => {
    if (await onSave(draft)) {
      onClose();
    }
  };
  const onKeyDown = (event: React.KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
    } else if (isAccelEnter(event)) {
      event.preventDefault();
      void save();
    }
  };
  return { draft, setDraft, save, onKeyDown };
}

function NoteEditor(props: INoteEditorProps): React.ReactElement {
  const { trans, onClose } = props;
  const { draft, setDraft, save, onKeyDown } = useNoteDraft(props);
  const buttons = [
    { label: trans.__('Save'), onClick: () => void save() },
    { label: trans.__('Cancel'), onClick: onClose }
  ];
  return (
    <div className={Classes.panelEditor} onKeyDown={onKeyDown}>
      <textarea
        autoFocus
        rows={NOTE_ROWS}
        value={draft}
        aria-label={trans.__('Note')}
        onChange={event => setDraft(event.target.value)}
      />
      <ButtonRow buttons={buttons} />
    </div>
  );
}

interface IRowProps {
  readonly deps: IPanelDeps;
  readonly adapter: IDocumentAdapter;
  readonly info: IHighlightInfo;
  readonly entry: IPaletteEntry | undefined;
}

function rowMeta(
  trans: TranslationBundle,
  info: IHighlightInfo,
  entry?: IPaletteEntry
): string {
  const label = entry?.label ?? info.color;
  return info.path.endsWith(NOTEBOOK_EXTENSION)
    ? `${label}, ${trans.__('Cell %1', info.sourceIndex + 1)}`
    : label;
}

function RowTitle({
  adapter,
  info
}: Pick<IRowProps, 'adapter' | 'info'>): React.ReactElement {
  const swatch = `${Classes.swatch} ${Classes.swatchPrefix}${info.color}`;
  return (
    <button
      type="button"
      className={Classes.panelText}
      onClick={() => void jumpTo(adapter, info)}
    >
      <span className={swatch} aria-hidden="true" />
      {info.text}
    </button>
  );
}

function rowButtons(
  { deps, adapter, info }: Omit<IRowProps, 'entry'>,
  onEdit: () => void
): IButtonSpec[] {
  const { trans, actions } = deps;
  const editLabel =
    info.note === null ? trans.__('Add note') : trans.__('Edit note');
  return [
    { label: editLabel, onClick: onEdit },
    {
      label: trans.__('Delete'),
      onClick: () => void removeHighlight(actions, adapter, info)
    }
  ];
}

function RowNote(props: Omit<IRowProps, 'entry'>): React.ReactElement {
  const [editing, setEditing] = useState(false);
  const { deps, adapter, info } = props;
  const onSave = (note: string): Promise<boolean> =>
    saveNote(deps.actions, adapter, info, note);
  if (editing) {
    return (
      <NoteEditor
        trans={deps.trans}
        initial={info.note ?? ''}
        onSave={onSave}
        onClose={() => setEditing(false)}
      />
    );
  }
  return (
    <>
      <p className={Classes.panelNote}>{info.note ?? ''}</p>
      <ButtonRow buttons={rowButtons(props, () => setEditing(true))} />
    </>
  );
}

function HighlightRow({
  deps,
  adapter,
  info,
  entry
}: IRowProps): React.ReactElement {
  return (
    <li className={Classes.panelItem}>
      <RowTitle adapter={adapter} info={info} />
      <span className={Classes.panelMeta}>
        {rowMeta(deps.trans, info, entry)}
      </span>
      <RowNote deps={deps} adapter={adapter} info={info} />
    </li>
  );
}

interface IChipProps {
  readonly label: string;
  readonly pressed: boolean;
  onClick(): void;
}

function Chip({ label, pressed, onClick }: IChipProps): React.ReactElement {
  return (
    <button
      type="button"
      className={Classes.panelChip}
      aria-pressed={pressed}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

interface IChipsProps {
  readonly trans: TranslationBundle;
  readonly palette: readonly IPaletteEntry[];
  readonly items: readonly IHighlightInfo[];
  readonly filter: string | null;
  onFilter(color: string | null): void;
}

function chipLabel(
  entry: IPaletteEntry,
  items: readonly IHighlightInfo[]
): string {
  return `${entry.label} (${items.filter(item => item.color === entry.name).length})`;
}

function ColorChips({
  palette,
  items,
  filter,
  onFilter
}: Omit<IChipsProps, 'trans'>): React.ReactElement {
  return (
    <>
      {palette.map(entry => (
        <Chip
          key={entry.name}
          label={chipLabel(entry, items)}
          pressed={filter === entry.name}
          onClick={() => onFilter(entry.name)}
        />
      ))}
    </>
  );
}

function FilterChips({ trans, ...rest }: IChipsProps): React.ReactElement {
  return (
    <div
      className={Classes.panelFilters}
      role="group"
      aria-label={trans.__('Filter by color')}
    >
      <Chip
        label={trans.__('All')}
        pressed={rest.filter === null}
        onClick={() => rest.onFilter(null)}
      />
      <ColorChips {...rest} />
    </div>
  );
}

interface IOrphansProps {
  readonly deps: IPanelDeps;
  readonly adapter: IDocumentAdapter;
  readonly orphans: readonly IOrphan[];
}

function OrphanRow({
  deps,
  adapter,
  orphan
}: Omit<IOrphansProps, 'orphans'> & { orphan: IOrphan }): React.ReactElement {
  const remove = (): void => void removeOrphan(deps.actions, adapter, orphan);
  return (
    <li className={Classes.panelItem}>
      <p className={Classes.panelNote}>{orphan.markdown}</p>
      <ButtonRow
        buttons={[{ label: deps.trans.__('Delete'), onClick: remove }]}
      />
    </li>
  );
}

function Orphans({
  deps,
  adapter,
  orphans
}: IOrphansProps): React.ReactElement | null {
  if (orphans.length === 0) {
    return null;
  }
  return (
    <section className={Classes.panelSection}>
      <h3>{deps.trans.__('Notes without a highlight')}</h3>
      <ul className={Classes.panelList}>
        {orphans.map(orphan => (
          <OrphanRow
            key={`${orphan.sourceIndex}:${orphan.identifier}`}
            deps={deps}
            adapter={adapter}
            orphan={orphan}
          />
        ))}
      </ul>
    </section>
  );
}

interface IViewProps {
  readonly deps: IPanelDeps;
  readonly data: IPanelData;
}

function ExportBar({ deps, data }: IViewProps): React.ReactElement {
  const { trans, exporter } = deps;
  const { adapter } = data;
  const disabled = adapter === null || data.items.length === 0;
  const run =
    (task: (adapter: IDocumentAdapter) => Promise<void>) => (): void => {
      if (adapter) {
        void task(adapter);
      }
    };
  const buttons = [
    {
      label: trans.__('Copy study sheet'),
      disabled,
      onClick: run(a => exporter.copy(a))
    },
    {
      label: trans.__('Save study sheet'),
      disabled,
      onClick: run(a => exporter.save(a))
    }
  ];
  return <ButtonRow buttons={buttons} />;
}

function emptyText(trans: TranslationBundle, data: IPanelData): string {
  return data.adapter
    ? trans.__(
        'No highlights yet. Select text in rendered markdown and choose Highlight.'
      )
    : trans.__('Open a markdown file or a notebook to see its highlights.');
}

function HighlightList({
  deps,
  adapter,
  items
}: Omit<IOrphansProps, 'orphans'> & {
  items: readonly IHighlightInfo[];
}): React.ReactElement {
  const palette = deps.palette();
  return (
    <ul className={Classes.panelList}>
      {items.map(info => (
        <HighlightRow
          key={`${info.sourceIndex}:${info.index}`}
          deps={deps}
          adapter={adapter}
          info={info}
          entry={palette.find(entry => entry.name === info.color)}
        />
      ))}
    </ul>
  );
}

function PanelView({ deps, data }: IViewProps): React.ReactElement {
  const [filter, setFilter] = useState<string | null>(null);
  const { adapter, items, orphans } = data;
  const visible =
    filter === null ? items : items.filter(item => item.color === filter);
  if (!adapter || (items.length === 0 && orphans.length === 0)) {
    return <p className={Classes.panelEmpty}>{emptyText(deps.trans, data)}</p>;
  }
  return (
    <div className={Classes.panelSection}>
      <div className={Classes.panelHeader}>
        <FilterChips
          trans={deps.trans}
          palette={deps.palette()}
          items={items}
          filter={filter}
          onFilter={setFilter}
        />
        <ExportBar deps={deps} data={data} />
      </div>
      <HighlightList deps={deps} adapter={adapter} items={visible} />
      <Orphans deps={deps} adapter={adapter} orphans={orphans} />
    </div>
  );
}

/** Sidebar listing the highlights and notes of the active document. */
export class HighlightPanel extends ReactWidget {
  private _adapter: IDocumentAdapter | null = null;
  private _data: IPanelData = EMPTY_DATA;
  private _timer: number | null = null;

  constructor(private readonly _deps: IPanelDeps) {
    super();
    this.id = PANEL_ID;
    this.addClass(Classes.panel);
    this.title.icon = editIcon;
    this.title.caption = _deps.trans.__('Highlights');
    _deps.paletteChanged.connect(this._onPaletteChanged, this);
  }

  setAdapter(adapter: IDocumentAdapter | null): void {
    this._adapter?.changed.disconnect(this._schedule, this);
    this._adapter = adapter;
    adapter?.changed.connect(this._schedule, this);
    this._refresh();
  }

  dispose(): void {
    if (this.isDisposed) {
      return;
    }
    this._cancelTimer();
    this._adapter?.changed.disconnect(this._schedule, this);
    this._deps.paletteChanged.disconnect(this._onPaletteChanged, this);
    Signal.clearData(this);
    super.dispose();
  }

  protected render(): React.ReactElement {
    return <PanelView deps={this._deps} data={this._data} />;
  }

  private _onPaletteChanged(): void {
    this.update();
  }

  private _cancelTimer(): void {
    if (this._timer !== null) {
      window.clearTimeout(this._timer);
      this._timer = null;
    }
  }

  private _schedule(): void {
    this._cancelTimer();
    this._timer = window.setTimeout(() => this._refresh(), PANEL_REFRESH_MS);
  }

  private _refresh(): void {
    this._cancelTimer();
    this._data = collect(this._adapter, this._deps.settings().defaultColor);
    this.update();
  }
}
