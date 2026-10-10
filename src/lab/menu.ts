import type { JupyterFrontEnd } from '@jupyterlab/application';
import type { TranslationBundle } from '@jupyterlab/translation';
import { IDisposable } from '@lumino/disposable';
import { Menu } from '@lumino/widgets';
import type { ContextMenu } from '@lumino/widgets';
import type { CaptureStore } from './captures';
import { CommandIds, MENU_RANK, RENDERED_SELECTOR } from './constants';
import type { HighlightRegistry } from './registry';
import { Timer } from './timer';

const SELECTORS: readonly string[] = [
  `.jp-MarkdownViewer ${RENDERED_SELECTOR}`,
  `.jp-Notebook .jp-MarkdownCell ${RENDERED_SELECTOR}`
];
const CAPTURE_RELEASE_DELAY_MS = 0;

export interface IMenuDeps {
  readonly app: {
    readonly commands: JupyterFrontEnd['commands'];
    readonly contextMenu: Pick<ContextMenu, 'addItem' | 'menu'>;
  };
  readonly registry: Pick<
    HighlightRegistry,
    'palette' | 'menuActions' | 'settings' | 'stateChanged'
  >;
  readonly captures: Pick<CaptureStore, 'release'>;
  readonly trans: TranslationBundle;
}

export class HighlightMenu implements IDisposable {
  private readonly _menu: Menu;
  private _placed: readonly IDisposable[] = [];
  private readonly _release = new Timer();
  private _disposed = false;

  constructor(private readonly _deps: IMenuDeps) {
    this._menu = new Menu({ commands: _deps.app.commands });
    this._menu.title.label = _deps.trans.__('Highlight');
    _deps.registry.stateChanged.connect(this._rebuild, this);
    _deps.app.contextMenu.menu.aboutToClose.connect(
      this._scheduleRelease,
      this
    );
    this._rebuild();
  }

  get isDisposed(): boolean {
    return this._disposed;
  }

  dispose(): void {
    if (this._disposed) {
      return;
    }
    this._disposed = true;
    this._deps.registry.stateChanged.disconnect(this._rebuild, this);
    this._deps.app.contextMenu.menu.aboutToClose.disconnect(
      this._scheduleRelease,
      this
    );
    this._release.dispose();
    this._unplace();
    this._menu.dispose();
  }

  private _rebuild(): void {
    this._fill();
    this._place();
  }

  private _fill(): void {
    const { registry } = this._deps;
    this._menu.clearItems();
    registry.palette.forEach(entry =>
      this._menu.addItem({
        command: CommandIds.highlight,
        args: { color: entry.name }
      })
    );
    this._menu.addItem({ type: 'separator' });
    this._menu.addItem({ command: CommandIds.addNote });
    this._menu.addItem({ command: CommandIds.remove });
    registry.menuActions.forEach(({ command, args }) =>
      this._menu.addItem({ command, args })
    );
  }

  private _place(): void {
    this._unplace();
    if (!this._deps.registry.settings.contextMenu) {
      return;
    }
    this._placed = SELECTORS.map(selector =>
      this._deps.app.contextMenu.addItem({
        type: 'submenu',
        submenu: this._menu,
        selector,
        rank: MENU_RANK
      })
    );
  }

  private _unplace(): void {
    this._placed.forEach(item => item.dispose());
    this._placed = [];
  }

  private _scheduleRelease(): void {
    this._release.start(
      () => this._deps.captures.release(),
      CAPTURE_RELEASE_DELAY_MS
    );
  }
}
