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
import type { Widget } from '@lumino/widgets';
import type { IHighlightColor } from '../tokens';
import { HighlightActions } from './actions';
import { HighlightApi } from './api';
import { CaptureStore } from './captures';
import { registerCommands } from './commands';
import { TRANSLATION_DOMAIN } from './constants';
import { TrackedDocuments } from './documents';
import { IExporter, StudySheetExporter } from './export';
import { createMarkDecorator } from './decorator';
import { HighlightMenu } from './menu';
import { NotePopover } from './popover';
import { RenderedHosts } from './hosts';
import { HighlightRegistry } from './registry';
import { installRenderer } from './renderer';
import { capture, ICapture } from './selection';
import { IHighlightSettings, readSettings } from './settings';
import { MarkdownFileAdapter } from './file-adapter';
import { NotebookAdapter } from './notebook-adapter';
import { connectedUntilDisposed } from './signals';
import type { IDocumentAdapter } from './sources';
import { PaletteStyles } from './styles';
import {
  IInteractionHandlers,
  WidgetInteractions
} from './widget-interactions';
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

interface IBaseParts {
  readonly trans: TranslationBundle;
  readonly registry: HighlightRegistry;
  readonly documents: TrackedDocuments;
}

interface ICoreParts extends IBaseParts {
  readonly hosts: RenderedHosts;
  readonly captures: CaptureStore;
  readonly api: HighlightApi;
}

interface IFeatureParts {
  readonly actions: HighlightActions;
  readonly exporter: IExporter;
  readonly popover: NotePopover;
  readonly tooltip: NoteTooltip;
}

export type IExtensionParts = ICoreParts & IFeatureParts;

function liveCapture(
  documents: TrackedDocuments,
  hosts: RenderedHosts
): ICapture | null {
  const adapter = documents.current();
  return adapter ? capture(adapter, hosts, window.getSelection(), null) : null;
}

function createApi(
  { registry, documents }: IBaseParts,
  hosts: RenderedHosts,
  captures: CaptureStore
): HighlightApi {
  return new HighlightApi({
    registry,
    hosts,
    adapterOf: widget => documents.adapterOf(widget),
    activeCapture: () => captures.active()
  });
}

function createLive(
  deps: IExtensionDeps,
  base: IBaseParts
): Pick<ICoreParts, 'hosts' | 'captures' | 'api'> {
  const { trans, registry, documents } = base;
  const hosts = new RenderedHosts(
    createMarkDecorator({
      trans,
      palette: () => registry.palette,
      defaultColor: () => registry.defaultColor
    })
  );
  const captures = new CaptureStore({
    live: () => liveCapture(documents, hosts),
    isMenuOpen: () => deps.app.contextMenu.menu.isAttached
  });
  return { hosts, captures, api: createApi(base, hosts, captures) };
}

function createCore(deps: IExtensionDeps): ICoreParts {
  const { app } = deps;
  const trans = (deps.translator ?? nullTranslator).load(TRANSLATION_DOMAIN);
  const registry = new HighlightRegistry(readSettings(deps.settings));
  const documents = new TrackedDocuments(() => app.shell.currentWidget);
  const base = { trans, registry, documents };
  return { ...base, ...createLive(deps, base) };
}

function createExporter(
  deps: IExtensionDeps,
  core: ICoreParts
): StudySheetExporter {
  const { trans, hosts, registry } = core;
  return new StudySheetExporter({
    docManager: deps.docManager,
    hosts,
    trans,
    settings: () => registry.settings,
    palette: () => registry.palette
  });
}

function createFeatures(deps: IExtensionDeps, core: ICoreParts): IFeatureParts {
  const { rendermime } = deps;
  const { trans, hosts, registry } = core;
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
    exporter: createExporter(deps, core),
    popover: new NotePopover({ actions, hosts, trans, settings, palette }),
    tooltip: new NoteTooltip({ rendermime, hosts, settings })
  };
}

function createParts(deps: IExtensionDeps): IExtensionParts {
  const core = createCore(deps);
  return { ...core, ...createFeatures(deps, core) };
}

export class HighlightExtension implements IDisposable {
  readonly parts: IExtensionParts;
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
    const { documents, captures, tooltip, popover, registry, api } = this.parts;
    this._owned.dispose();
    documents.dispose();
    tooltip.dispose();
    popover.dispose();
    captures.dispose();
    api.dispose();
    registry.dispose();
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
    const { registry } = this.parts;
    return connectedUntilDisposed(settings.changed, () =>
      registry.updateSettings(readSettings(settings))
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
