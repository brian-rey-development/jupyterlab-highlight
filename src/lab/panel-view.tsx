import type { TranslationBundle } from '@jupyterlab/translation';
import React, { useState } from 'react';
import type { IPaletteEntry } from '../core';
import { Classes } from './constants';
import { ButtonRow, Chip, IButtonSpec } from './panel-controls';
import type { IPanelData, IRow } from './panel-data';
import type { IPanelDeps } from './panel-deps';
import { HighlightList, Orphans } from './panel-rows';
import type { IDocumentAdapter } from './sources';
import type { ButtonId } from './ui-constants';

interface IViewProps {
  readonly deps: IPanelDeps;
  readonly data: IPanelData;
  onRemoved(): void;
}

interface IChipsProps {
  readonly trans: TranslationBundle;
  readonly palette: readonly IPaletteEntry[];
  readonly data: IPanelData;
  readonly filter: string | null;
  onFilter(color: string | null): void;
}

function ColorChips(props: IChipsProps): React.ReactElement {
  const { trans, palette, data, filter, onFilter } = props;
  const count = (name: string): number =>
    data.rows.filter(row => row.info.color === name).length;
  const chip = (entry: IPaletteEntry): React.ReactElement => (
    <Chip
      key={entry.name}
      label={trans.__('%1 (%2)', entry.label, count(entry.name))}
      pressed={filter === entry.name}
      onClick={() => onFilter(entry.name)}
    />
  );
  return <>{palette.map(chip)}</>;
}

function FilterChips(props: IChipsProps): React.ReactElement {
  const { trans, filter, onFilter } = props;
  return (
    <div
      className={Classes.panelFilters}
      role="group"
      aria-label={trans.__('Filter by color')}
    >
      <Chip
        label={trans.__('All')}
        pressed={filter === null}
        onClick={() => onFilter(null)}
      />
      <ColorChips {...props} />
    </div>
  );
}

function exportSpec(
  id: ButtonId,
  label: string,
  { adapter, rows }: IPanelData,
  task: (adapter: IDocumentAdapter) => Promise<void>
): IButtonSpec {
  const onClick = (): void => {
    if (adapter) {
      void task(adapter);
    }
  };
  return {
    id,
    label,
    disabled: adapter === null || rows.length === 0,
    onClick
  };
}

function exportSpecs(
  { trans, exporter }: IPanelDeps,
  data: IPanelData
): IButtonSpec[] {
  return [
    exportSpec('copy', trans.__('Copy study sheet'), data, a =>
      exporter.copy(a)
    ),
    exportSpec('save', trans.__('Save study sheet'), data, a =>
      exporter.save(a)
    )
  ];
}

function statusText(trans: TranslationBundle, data: IPanelData): string {
  if (!data.adapter) {
    return trans.__(
      'Open a markdown file or a notebook to see its highlights.'
    );
  }
  return data.rows.length === 0 && data.orphans.length === 0
    ? trans.__(
        'No highlights yet. Select text in rendered markdown and choose Highlight.'
      )
    : '';
}

function PanelHeader(props: IViewProps & IFilterState): React.ReactElement {
  const { deps, data, filter, setFilter } = props;
  return (
    <div className={Classes.panelHeader}>
      <FilterChips
        trans={deps.trans}
        palette={deps.palette()}
        data={data}
        filter={filter}
        onFilter={setFilter}
      />
      <ButtonRow buttons={exportSpecs(deps, data)} />
    </div>
  );
}

interface IFilterState {
  readonly filter: string | null;
  setFilter(color: string | null): void;
}

function FilterStatus({
  deps,
  hidden
}: {
  deps: IPanelDeps;
  hidden: boolean;
}): React.ReactElement {
  return (
    <p role="status" className={Classes.panelEmpty}>
      {hidden ? deps.trans.__('No highlights with this color.') : ''}
    </p>
  );
}

function visibleRows(data: IPanelData, filter: string | null): IRow[] {
  return data.rows.filter(r => filter === null || r.info.color === filter);
}

function PanelContent(
  props: IViewProps & { adapter: IDocumentAdapter }
): React.ReactElement {
  const [filter, setFilter] = useState<string | null>(null);
  const { deps, data, adapter, onRemoved } = props;
  const rows = visibleRows(data, filter);
  const list = { deps, adapter, onRemoved };
  return (
    <div className={Classes.panelSection}>
      <PanelHeader {...props} filter={filter} setFilter={setFilter} />
      <HighlightList rows={rows} {...list} />
      <Orphans orphans={data.orphans} {...list} />
      <FilterStatus deps={deps} hidden={filter !== null && rows.length === 0} />
    </div>
  );
}

export function PanelView(props: IViewProps): React.ReactElement {
  const { deps, data } = props;
  const { adapter } = data;
  const listed = data.rows.length > 0 || data.orphans.length > 0;
  return (
    <>
      <p role="status" className={Classes.panelEmpty}>
        {statusText(deps.trans, data)}
      </p>
      {adapter && listed && <PanelContent {...props} adapter={adapter} />}
      {data.skipped > 0 && (
        <p className={Classes.panelEmpty}>
          {deps.trans.__(
            'Some content is too large to analyze and is not listed.'
          )}
        </p>
      )}
    </>
  );
}
