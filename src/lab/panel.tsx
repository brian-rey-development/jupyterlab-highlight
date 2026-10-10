import { editIcon, ReactWidget } from '@jupyterlab/ui-components';
import { Signal } from '@lumino/signaling';
import React from 'react';
import { Classes, PANEL_ID, PANEL_REFRESH_MS } from './constants';
import { collect, EMPTY_DATA, IPanelData, SegmentCache } from './panel-data';
import type { IPanelDeps } from './panel-deps';
import { PanelView } from './panel-view';
import type { IDocumentAdapter } from './sources';
import { Timer } from './timer';

/** Does no work while hidden and refreshes when shown again. */
export class HighlightPanel extends ReactWidget {
  private _adapter: IDocumentAdapter | null = null;
  private _data: IPanelData = EMPTY_DATA;
  private _stale = true;
  private readonly _cache: SegmentCache;
  private readonly _timer = new Timer();

  constructor(private readonly _deps: IPanelDeps) {
    super();
    this._cache = new SegmentCache(_deps.hosts);
    this.id = PANEL_ID;
    this.node.tabIndex = -1;
    this.node.setAttribute('role', 'region');
    this.node.setAttribute('aria-label', _deps.trans.__('Highlights'));
    this.addClass(Classes.panel);
    this.title.icon = editIcon;
    this.title.caption = _deps.trans.__('Highlights');
    _deps.paletteChanged.connect(this._refresh, this);
  }

  setAdapter(adapter: IDocumentAdapter | null): void {
    if (adapter !== this._adapter) {
      this._adapter?.changed.disconnect(this._schedule, this);
      this._adapter = adapter;
      adapter?.changed.connect(this._schedule, this);
      this._cache.clear();
    }
    this._refresh();
  }

  dispose(): void {
    if (this.isDisposed) {
      return;
    }
    this._timer.dispose();
    this._adapter?.changed.disconnect(this._schedule, this);
    this._deps.paletteChanged.disconnect(this._refresh, this);
    Signal.clearData(this);
    super.dispose();
  }

  protected onAfterShow(): void {
    if (this._stale) {
      this._refresh();
    }
  }

  protected render(): React.ReactElement {
    return (
      <PanelView
        deps={this._deps}
        data={this._data}
        onRemoved={() => this.node.focus()}
      />
    );
  }

  private _schedule(): void {
    if (this.isVisible) {
      this._timer.start(() => this._refresh(), PANEL_REFRESH_MS);
    } else {
      this._stale = true;
    }
  }

  private _refresh(): void {
    this._timer.cancel();
    if (!this.isVisible) {
      this._stale = true;
      return;
    }
    this._stale = false;
    const { defaultColor } = this._deps.settings();
    this._data = collect(this._adapter, this._cache, defaultColor);
    this.update();
  }
}
