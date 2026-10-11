import type { TranslationBundle } from '@jupyterlab/translation';
import React, { useState } from 'react';
import type { IPaletteEntry } from '../core';
import { Classes } from './constants';
import { ButtonId, ButtonRow, Chip, IButtonSpec } from './controls';
import type { IPanelData, IRow } from './panel-data';
import type { IPanelDeps } from './panel-deps';
import { Orphans } from './panel-orphans';
import { HighlightList } from './panel-rows';
import { skippedText, statusText } from './panel-status';
import type { IDocumentAdapter } from './sources';

interface IViewProps {
  readonly deps: IPanelDeps;
  readonly data: IPanelData;
  readonly failed: boolean;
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

function baseName(path: string): string {
  return path.split('/').pop() ?? path;
}

function PanelHeader(props: IViewProps & IFilterState): React.ReactElement {
  const { deps, data, filter, setFilter } = props;
  return (
    <div className={Classes.panelHeader}>
      <h2 className={Classes.panelDocument}>
        {baseName(data.adapter?.path ?? '')}
      </h2>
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

function useFilter(adapter: IDocumentAdapter): IFilterState {
  const [state, setState] = useState<{
    adapter: IDocumentAdapter;
    filter: string | null;
  }>({ adapter, filter: null });
  return {
    filter: state.adapter === adapter ? state.filter : null,
    setFilter: filter => setState({ adapter, filter })
  };
}

function PanelContent(
  props: IViewProps & { adapter: IDocumentAdapter }
): React.ReactElement {
  const { deps, data, adapter, onRemoved } = props;
  const { filter, setFilter } = useFilter(adapter);
  const visible = visibleRows(data, filter);
  const list = { deps, adapter, onRemoved };
  return (
    <div className={Classes.panelSection}>
      <PanelHeader {...props} filter={filter} setFilter={setFilter} />
      <HighlightList rows={data.rows} filter={filter} {...list} />
      <Orphans orphans={data.orphans} {...list} />
      <FilterStatus
        deps={deps}
        hidden={filter !== null && visible.length === 0}
      />
    </div>
  );
}

export function PanelView(props: IViewProps): React.ReactElement {
  const { deps, data, failed } = props;
  const { adapter } = data;
  const listed = data.rows.length > 0 || data.orphans.length > 0;
  return (
    <>
      <p role="status" className={Classes.panelEmpty}>
        {failed
          ? deps.trans.__('Could not read this document.')
          : statusText(deps.trans, data)}
      </p>
      {adapter && listed && <PanelContent {...props} adapter={adapter} />}
      {data.skipped.length > 0 && (
        <p role="status" className={Classes.panelEmpty}>
          {skippedText(deps.trans, data)}
        </p>
      )}
    </>
  );
}
