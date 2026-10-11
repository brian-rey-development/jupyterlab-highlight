import { ReactWidget } from '@jupyterlab/ui-components';
import { Signal } from '@lumino/signaling';
import React from 'react';
import { Classes, EXTENSION_ID, PANEL_ID, PANEL_REFRESH_MS } from './constants';
import type { IPanelDeps } from './panel-deps';
import { PanelModel } from './panel-model';
import { PanelView } from './panel-view';
import type { IDocumentAdapter } from './sources';
import { Timer } from './timer';

/** Does no work while hidden and refreshes when shown again. */
export class HighlightPanel extends ReactWidget {
  private _adapter: IDocumentAdapter | null = null;
  private _stale = true;
  private _failed = false;
  private _reported = false;
  private readonly _model: PanelModel;
  private readonly _timer = new Timer();

  constructor(private readonly _deps: IPanelDeps) {
    super();
    this._model = new PanelModel(_deps.hosts);
    this.id = PANEL_ID;
    this.node.tabIndex = -1;
    this.node.setAttribute('role', 'region');
    this.node.setAttribute('aria-label', _deps.trans.__('Highlights'));
    this.addClass(Classes.panel);
    this.title.caption = _deps.trans.__('Highlights');
    _deps.paletteChanged.connect(this._onPalette, this);
  }

  setAdapter(adapter: IDocumentAdapter | null): void {
    const switched = adapter !== this._adapter;
    if (switched) {
      this._adapter?.changed.disconnect(this._schedule, this);
      this._adapter = adapter;
      adapter?.changed.connect(this._schedule, this);
      this._model.reset();
    }
    this._refresh(switched);
  }

  dispose(): void {
    if (this.isDisposed) {
      return;
    }
    this._timer.dispose();
    this._adapter?.changed.disconnect(this._schedule, this);
    this._deps.paletteChanged.disconnect(this._onPalette, this);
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
        data={this._model.data}
        failed={this._failed}
        onRemoved={() => this.node.focus()}
      />
    );
  }

  private _onPalette(): void {
    this._refresh(true);
  }

  private _schedule(): void {
    if (this.isVisible) {
      this._timer.start(() => this._refresh(), PANEL_REFRESH_MS);
    } else {
      this._stale = true;
    }
  }

  private _refresh(redraw = false): void {
    this._timer.cancel();
    if (!this.isVisible) {
      this._stale = true;
      return;
    }
    const before = this._model.data;
    const failed = this._read();
    if (redraw || failed !== this._failed || before !== this._model.data) {
      this._failed = failed;
      this.update();
    }
  }

  private _read(): boolean {
    try {
      this._model.read(this._adapter, this._deps.settings().defaultColor);
      this._stale = false;
      return false;
    } catch (error) {
      this._stale = true;
      this._report(error);
      return true;
    }
  }

  private _report(error: unknown): void {
    if (!this._reported) {
      this._reported = true;
      console.error(`${EXTENSION_ID}: the highlight panel failed.`, error);
    }
  }
}
