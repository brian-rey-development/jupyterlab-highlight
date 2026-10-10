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
import type { IHighlightColor } from '../tokens';
import { HighlightActions } from './actions';
import { CaptureStore } from './captures';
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
import { capture, ICapture } from './selection';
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

interface IState {
  readonly trans: TranslationBundle;
  readonly documents: TrackedDocuments;
  readonly hosts: RenderedHosts;
  readonly captures: CaptureStore;
  readonly registry: HighlightRegistry;
}

interface IFeatures {
  readonly actions: HighlightActions;
  readonly exporter: IExporter;
  readonly popover: NotePopover;
  readonly tooltip: NoteTooltip;
}

type IParts = IState & IFeatures;

let styleInstances = 0;

function liveCapture(
  documents: TrackedDocuments,
  hosts: RenderedHosts
): ICapture | null {
  const adapter = documents.current();
  return adapter ? capture(adapter, hosts, window.getSelection(), null) : null;
}

function createRegistry(
  deps: IExtensionDeps,
  documents: TrackedDocuments,
  captures: CaptureStore
): HighlightRegistry {
  return new HighlightRegistry(
    {
      adapterOf: widget => documents.adapterOf(widget),
      activeCapture: () => captures.active()
    },
    readSettings(deps.settings)
  );
}

function createState(deps: IExtensionDeps): IState {
  const { app } = deps;
  const trans = (deps.translator ?? nullTranslator).load(TRANSLATION_DOMAIN);
  const documents = new TrackedDocuments(() => app.shell.currentWidget);
  const hosts: RenderedHosts = new RenderedHosts(
    createMarkDecorator({
      trans,
      palette: () => registry.palette,
      defaultColor: () => registry.defaultColor
    })
  );
  const captures = new CaptureStore({
    live: () => liveCapture(documents, hosts),
    isMenuOpen: () => app.contextMenu.menu.isAttached
  });
  const registry: HighlightRegistry = createRegistry(deps, documents, captures);
  return { trans, documents, hosts, captures, registry };
}

function createFeatures(deps: IExtensionDeps, state: IState): IFeatures {
  const { rendermime, docManager } = deps;
  const { trans, hosts, registry } = state;
  const settings = (): IHighlightSettings => registry.settings;
  const palette = (): readonly IHighlightColor[] => registry.palette;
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

function createParts(deps: IExtensionDeps): IParts {
  const state = createState(deps);
  return { ...state, ...createFeatures(deps, state) };
}

export function connectedUntilDisposed<S, A>(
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
  readonly hosts: RenderedHosts;
  private readonly _owned = new DisposableSet();
  private readonly _parts: IParts;
  private _disposed = false;

  constructor(private readonly _deps: IExtensionDeps) {
    const parts = createParts(_deps);
    this._parts = parts;
    ({ trans: this.trans, registry: this.registry } = parts);
    ({ documents: this.documents, actions: this.actions } = parts);
    ({ exporter: this.exporter, hosts: this.hosts } = parts);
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
    const { captures, tooltip, popover } = this._parts;
    this._owned.dispose();
    this.documents.dispose();
    tooltip.dispose();
    popover.dispose();
    captures.dispose();
    this.registry.dispose();
  }

  private _start(): void {
    const { rendermime, settings } = this._deps;
    const { hosts, popover, documents } = this._parts;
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
    return new HighlightMenu({
      app: this._deps.app,
      registry: this.registry,
      captures: this._parts.captures,
      trans: this.trans
    });
  }

  private _commands(): IDisposable {
    const { captures, popover, hosts } = this._parts;
    return registerCommands({
      app: this._deps.app,
      colors: this.registry,
      captures,
      actions: this.actions,
      popover,
      hosts,
      exporter: this.exporter,
      documents: this.documents,
      trans: this.trans,
      palette: this._deps.palette
    });
  }

  private _styles(): IDisposable {
    styleInstances += 1;
    const styles = new PaletteStyles(String(styleInstances));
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
      this._parts.hosts,
      this._handlers()
    );
    this.documents.add(adapter, interactions);
  }

  private _handlers(): IInteractionHandlers {
    const { captures, popover, tooltip } = this._parts;
    return {
      contextMenu: selection =>
        captures.hold(this.registry.settings.contextMenu ? selection : null),
      openMark: (adapter, mark) => popover.openMark(adapter, mark),
      hoverMark: (adapter, mark) =>
        mark ? tooltip.show(adapter, mark) : tooltip.hide()
    };
  }
}
