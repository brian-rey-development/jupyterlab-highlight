import React, { useState } from 'react';
import type { IPaletteEntry } from '../core';
import { Classes } from './constants';
import type { IRow } from './panel-data';
import type { IListProps, IPanelDeps } from './panel-deps';
import { useRemovalFocus } from './panel-focus';
import { jumpTo } from './panel-navigation';
import { IRowProps, RowNote } from './panel-row-note';

interface IEntry {
  readonly row: IRow;
  readonly gone: boolean;
}

type Pinned = ReadonlyMap<string, IRow>;

function rowMeta({
  deps,
  adapter,
  row,
  entry
}: Omit<IRowProps, 'meta'>): string {
  const { info } = row;
  const label = entry?.label ?? info.color;
  return adapter.isNotebook
    ? deps.trans.__('%1, cell %2', label, info.sourceIndex + 1)
    : label;
}

function RowTitle(props: IRowProps): React.ReactElement {
  const { deps, adapter, row, meta } = props;
  const { info } = row;
  const swatch = `${Classes.swatch} ${Classes.swatchPrefix}${info.color}`;
  return (
    <button
      type="button"
      className={Classes.panelText}
      aria-label={deps.trans.__('%1, %2', info.text, meta)}
      onClick={() => void jumpTo(deps, adapter, row)}
    >
      <span className={swatch} aria-hidden="true" />
      {info.text}
    </button>
  );
}

function GoneNotice({ deps }: { deps: IPanelDeps }): React.ReactElement {
  return (
    <p role="status" className={Classes.panelMeta}>
      {deps.trans.__(
        'This highlight is no longer in the document. Your draft is kept until you discard it.'
      )}
    </p>
  );
}

function RowMeta(props: IRowProps): React.ReactElement {
  const { deps, row, gone, meta } = props;
  const missing = row.info.noteMissing;
  return (
    <>
      <span className={Classes.panelMeta}>
        {meta}
        {missing && (
          <span className={Classes.panelBadge}>
            {deps.trans.__('Note missing')}
          </span>
        )}
      </span>
      {gone && <GoneNotice deps={deps} />}
    </>
  );
}

function HighlightRow(props: Omit<IRowProps, 'meta'>): React.ReactElement {
  const full = { ...props, meta: rowMeta(props) };
  return (
    <li className={Classes.panelItem}>
      <RowTitle {...full} />
      <RowMeta {...full} />
      <RowNote {...full} />
    </li>
  );
}

function entriesOf(
  rows: readonly IRow[],
  filter: string | null,
  pinned: Pinned
): IEntry[] {
  const shown = rows
    .filter(
      r => filter === null || r.info.color === filter || pinned.has(r.key)
    )
    .map(row => ({ row, gone: false }));
  const present = new Set(rows.map(r => r.key));
  const gone = Array.from(pinned)
    .filter(([key]) => !present.has(key))
    .map(([, row]) => ({ row, gone: true }));
  return [...shown, ...gone];
}

function withRow(pinned: Pinned, key: string, row: IRow | null): Pinned {
  if ((pinned.get(key) ?? null) === row) {
    return pinned;
  }
  const next = new Map(pinned);
  if (row) {
    next.set(key, row);
  } else {
    next.delete(key);
  }
  return next;
}

interface IListViewProps extends IListProps {
  readonly rows: readonly IRow[];
  readonly filter: string | null;
}

type Pin = (key: string, row: IRow | null) => void;

function usePinnedRows(): readonly [Pinned, Pin] {
  const [pinned, setPinned] = useState<Pinned>(new Map());
  const pin: Pin = (key, row) => setPinned(now => withRow(now, key, row));
  return [pinned, pin];
}

function editingHandler(
  entries: readonly IEntry[],
  removed: (index: number) => void,
  pin: Pin
): Pin {
  return (key, row) => {
    const at = entries.findIndex(e => e.gone && e.row.key === key);
    if (row === null && at >= 0) {
      removed(at);
    }
    pin(key, row);
  };
}

function entryOf(palette: readonly IPaletteEntry[], { info }: IRow) {
  return palette.find(e => e.name === info.color);
}

export function HighlightList(props: IListViewProps): React.ReactElement {
  const { rows, filter, ...rest } = props;
  const [pinned, pin] = usePinnedRows();
  const entries = entriesOf(rows, filter, pinned);
  const [list, removed] = useRemovalFocus(entries.length, rest.onRemoved);
  const onEditing = editingHandler(entries, removed, pin);
  const palette = rest.deps.palette();
  return (
    <ul className={Classes.panelList} ref={list}>
      {entries.map(({ row, gone }, index) => (
        <HighlightRow
          key={row.key}
          {...{ row, gone, onEditing, ...rest }}
          entry={entryOf(palette, row)}
          onRemoved={() => removed(index)}
        />
      ))}
    </ul>
  );
}
