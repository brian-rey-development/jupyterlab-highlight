import type { IWidgetTracker } from '@jupyterlab/apputils';
import type { ISettingRegistry } from '@jupyterlab/settingregistry';
import {
  DisposableDelegate,
  DisposableSet,
  IDisposable
} from '@lumino/disposable';
import type { Widget } from '@lumino/widgets';
import { registerCommands } from './commands';
import { createParts, ExtensionParts, IExtensionDeps } from './extension-parts';
import { MarkdownFileAdapter } from './file-adapter';
import { HighlightMenu } from './menu';
import { NotebookAdapter } from './notebook-adapter';
import { installRenderer } from './renderer';
import { readSettings } from './settings';
import { connectedUntilDisposed } from './signals';
import type { IDocumentAdapter } from './sources';
import { PaletteStyles } from './styles';
import {
  IInteractionHandlers,
  WidgetInteractions
} from './widget-interactions';

export class HighlightExtension implements IDisposable {
  readonly parts: ExtensionParts;
  private readonly _owned = new DisposableSet();
  private _disposed = false;

  constructor(private readonly _deps: IExtensionDeps) {
    this.parts = createParts(_deps);
    this._start();
  }

  get isDisposed(): boolean {
    return this._disposed;
  }

  dispose(): void {
    if (this._disposed) {
      return;
    }
    this._disposed = true;
    const { documents, captures, tooltip, popover, registry, api, hosts } =
      this.parts;
    this._owned.dispose();
    documents.dispose();
    tooltip.dispose();
    popover.dispose();
    captures.dispose();
    api.dispose();
    registry.dispose();
    hosts.analyses.clear();
  }

  private _start(): void {
    const { rendermime, settings } = this._deps;
    const { hosts, popover, documents } = this.parts;
    this._owned.add(installRenderer(rendermime, hosts));
    this._owned.add(this._styles());
    this._owned.add(this._followSettings(settings));
    this._owned.add(this._commands());
    this._owned.add(this._menu());
    this._owned.add(
      connectedUntilDisposed(documents.removed, () => popover.close())
    );
    this._track(this._deps.markdownTracker, w => new MarkdownFileAdapter(w));
    this._track(this._deps.notebookTracker, w => new NotebookAdapter(w));
  }

  private _menu(): IDisposable {
    const { registry, captures, trans } = this.parts;
    return new HighlightMenu({
      app: this._deps.app,
      registry,
      captures,
      trans
    });
  }

  private _commands(): IDisposable {
    const { registry, ...parts } = this.parts;
    return registerCommands({
      app: this._deps.app,
      colors: registry,
      captures: parts.captures,
      actions: parts.actions,
      popover: parts.popover,
      hosts: parts.hosts,
      exporter: parts.exporter,
      documents: parts.documents,
      trans: parts.trans,
      palette: this._deps.palette
    });
  }

  private _styles(): IDisposable {
    const { registry } = this.parts;
    const styles = new PaletteStyles();
    const update = (): void =>
      styles.update(registry.palette, registry.defaultColor);
    update();
    const connection = connectedUntilDisposed(registry.paletteChanged, update);
    return new DisposableDelegate(() => {
      connection.dispose();
      styles.dispose();
    });
  }

  private _followSettings(settings: ISettingRegistry.ISettings): IDisposable {
    const { registry, reportDropped } = this.parts;
    return connectedUntilDisposed(settings.changed, () =>
      registry.updateSettings(readSettings(settings, reportDropped))
    );
  }

  private _track<W extends Widget>(
    tracker: IWidgetTracker<W> | null,
    createAdapter: (widget: W) => IDocumentAdapter
  ): void {
    if (!tracker) {
      return;
    }
    const add = (widget: W): void => this._add(createAdapter(widget));
    tracker.forEach(add);
    this._owned.add(
      connectedUntilDisposed(tracker.widgetAdded, (_, widget) => add(widget))
    );
  }

  private _add(adapter: IDocumentAdapter): void {
    const { hosts, documents } = this.parts;
    const interactions = new WidgetInteractions(
      adapter,
      hosts,
      this._handlers()
    );
    documents.add(adapter, interactions);
  }

  private _handlers(): IInteractionHandlers {
    const { captures, popover, tooltip, registry } = this.parts;
    return {
      contextMenu: selection =>
        captures.hold(registry.settings.contextMenu ? selection : null),
      openMark: (adapter, mark) => popover.openMark(adapter, mark),
      hoverMark: (adapter, mark) =>
        mark ? tooltip.show(adapter, mark) : tooltip.hide()
    };
  }
}
