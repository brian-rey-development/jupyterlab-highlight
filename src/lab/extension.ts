import type { JupyterFrontEnd } from '@jupyterlab/application';
import type { ICommandPalette, IWidgetTracker } from '@jupyterlab/apputils';
import type { IDocumentManager } from '@jupyterlab/docmanager';
import type { IMarkdownViewerTracker } from '@jupyterlab/markdownviewer';
import type { INotebookTracker } from '@jupyterlab/notebook';
import type { IRenderMimeRegistry } from '@jupyterlab/rendermime';
import type { ISettingRegistry } from '@jupyterlab/settingregistry';
import { ITranslator, nullTranslator } from '@jupyterlab/translation';
import type { TranslationBundle } from '@jupyterlab/translation';
import {
  DisposableDelegate,
  DisposableSet,
  IDisposable
} from '@lumino/disposable';
import type { ISignal } from '@lumino/signaling';
import type { Widget } from '@lumino/widgets';
import { HighlightActions } from './actions';
import { registerCommands } from './commands';
import { TRANSLATION_DOMAIN } from './constants';
import { TrackedDocuments } from './documents';
import { IExporter, StudySheetExporter } from './export';
import {
  createMarkDecorator,
  IInteractionHandlers,
  WidgetInteractions
} from './interactions';
import { HighlightMenu } from './menu';
import { NotePopover } from './popover';
import { HighlightRegistry } from './registry';
import { installRenderer, RenderedHosts } from './renderer';
import { capture } from './selection';
import { IHighlightSettings, readSettings } from './settings';
import {
  IDocumentAdapter,
  MarkdownFileAdapter,
  NotebookAdapter
} from './sources';
import { PaletteStyles } from './styles';
import { NoteTooltip } from './tooltip';

export interface IExtensionDeps {
  readonly app: JupyterFrontEnd;
  readonly rendermime: IRenderMimeRegistry;
  readonly settings: ISettingRegistry.ISettings;
  readonly docManager: IDocumentManager;
  readonly translator: ITranslator | null;
  readonly palette: ICommandPalette | null;
  readonly markdownTracker: IMarkdownViewerTracker | null;
  readonly notebookTracker: INotebookTracker | null;
}

interface ICore {
  readonly trans: TranslationBundle;
  readonly documents: TrackedDocuments;
  readonly hosts: RenderedHosts;
  readonly registry: HighlightRegistry;
}

interface IUi {
  readonly actions: HighlightActions;
  readonly exporter: IExporter;
  readonly popover: NotePopover;
  readonly tooltip: NoteTooltip;
}

function createCore(deps: IExtensionDeps): ICore {
  const trans = (deps.translator ?? nullTranslator).load(TRANSLATION_DOMAIN);
  const documents = new TrackedDocuments(() => deps.app.shell.currentWidget);
  const hosts = new RenderedHosts(createMarkDecorator(trans));
  const registry = new HighlightRegistry(
    {
      adapterOf: widget => documents.adapterOf(widget),
      liveCapture: () => {
        const adapter = documents.current();
        return adapter
          ? capture(adapter, hosts, window.getSelection(), null)
          : null;
      }
    },
    readSettings(deps.settings)
  );
  return { trans, documents, hosts, registry };
}

function createUi(deps: IExtensionDeps, core: ICore): IUi {
  const { rendermime, docManager } = deps;
  const { trans, hosts, registry } = core;
  const settings = (): IHighlightSettings => registry.settings;
  const palette = (): HighlightRegistry['palette'] => registry.palette;
  const actions = new HighlightActions({
    rendermime,
    trans,
    settings,
    emit: change => registry.emit(change)
  });
  return {
    actions,
    exporter: new StudySheetExporter({ docManager, trans, settings, palette }),
    popover: new NotePopover({ actions, hosts, trans, settings, palette }),
    tooltip: new NoteTooltip({ rendermime, hosts, settings })
  };
}

function connectedUntilDisposed<S, A>(
  signal: ISignal<S, A>,
  slot: (sender: S, args: A) => void
): IDisposable {
  signal.connect(slot);
  return new DisposableDelegate(() => signal.disconnect(slot));
}

/** Everything the main plugin creates, owned and disposed in one place. */
export class HighlightExtension implements IDisposable {
  readonly trans: TranslationBundle;
  readonly registry: HighlightRegistry;
  readonly documents: TrackedDocuments;
  readonly actions: HighlightActions;
  readonly exporter: IExporter;
  private readonly _owned = new DisposableSet();
  private readonly _hosts: RenderedHosts;
  private readonly _popover: NotePopover;
  private readonly _tooltip: NoteTooltip;
  private _disposed = false;

  constructor(private readonly _deps: IExtensionDeps) {
    const core = createCore(_deps);
    const ui = createUi(_deps, core);
    ({ trans: this.trans, registry: this.registry } = core);
    ({ documents: this.documents, hosts: this._hosts } = core);
    ({ actions: this.actions, exporter: this.exporter } = ui);
    ({ popover: this._popover, tooltip: this._tooltip } = ui);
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
    this._owned.dispose();
    this.documents.dispose();
    this._tooltip.dispose();
    this._popover.dispose();
    this.registry.dispose();
  }

  private _start(): void {
    const { app, rendermime, settings } = this._deps;
    this._owned.add(installRenderer(rendermime, this._hosts));
    this._owned.add(this._styles());
    this._owned.add(this._followSettings(settings));
    this._owned.add(this._commands());
    this._owned.add(
      new HighlightMenu({ app, registry: this.registry, trans: this.trans })
    );
    this._track(this._deps.markdownTracker, w => new MarkdownFileAdapter(w));
    this._track(this._deps.notebookTracker, w => new NotebookAdapter(w));
  }

  private _commands(): IDisposable {
    return registerCommands({
      app: this._deps.app,
      registry: this.registry,
      actions: this.actions,
      popover: this._popover,
      hosts: this._hosts,
      exporter: this.exporter,
      documents: this.documents,
      trans: this.trans,
      palette: this._deps.palette
    });
  }

  private _styles(): IDisposable {
    const styles = new PaletteStyles();
    const update = (): void =>
      styles.update(this.registry.palette, this.registry.defaultColor);
    update();
    const connection = connectedUntilDisposed(
      this.registry.paletteChanged,
      update
    );
    return new DisposableDelegate(() => {
      connection.dispose();
      styles.dispose();
    });
  }

  private _followSettings(settings: ISettingRegistry.ISettings): IDisposable {
    return connectedUntilDisposed(settings.changed, () =>
      this.registry.updateSettings(readSettings(settings))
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
    const interactions = new WidgetInteractions(
      adapter,
      this._hosts,
      this._handlers()
    );
    this.documents.add(adapter, interactions);
  }

  private _handlers(): IInteractionHandlers {
    return {
      contextMenu: selection => this.registry.setCapture(selection),
      openMark: (adapter, mark) => this._popover.openMark(adapter, mark),
      hoverMark: (adapter, mark) =>
        mark ? this._tooltip.show(adapter, mark) : this._tooltip.hide()
    };
  }
}
