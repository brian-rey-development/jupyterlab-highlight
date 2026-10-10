import type { JupyterFrontEnd } from '@jupyterlab/application';
import { Notification } from '@jupyterlab/apputils';
import type { ICommandPalette } from '@jupyterlab/apputils';
import type { IDocumentManager } from '@jupyterlab/docmanager';
import type { IMarkdownViewerTracker } from '@jupyterlab/markdownviewer';
import type { INotebookTracker } from '@jupyterlab/notebook';
import type { IRenderMimeRegistry } from '@jupyterlab/rendermime';
import type { ISettingRegistry } from '@jupyterlab/settingregistry';
import { ITranslator, nullTranslator } from '@jupyterlab/translation';
import type { TranslationBundle } from '@jupyterlab/translation';
import type { IHighlightColor } from '../tokens';
import { HighlightActions } from './actions';
import { HighlightApi } from './api';
import { CaptureStore } from './captures';
import { NOTIFICATION_MS, TRANSLATION_DOMAIN } from './constants';
import { TrackedDocuments } from './documents';
import { IExporter, StudySheetExporter } from './export';
import { createMarkDecorator } from './decorator';
import { NotePopover } from './popover';
import { RenderedHosts } from './hosts';
import { HighlightRegistry } from './registry';
import { capture, ICapture } from './selection';
import { IHighlightSettings, onceDropped, readSettings } from './settings';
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
  readonly reportDropped: (count: number) => void;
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

export type ExtensionParts = ICoreParts & IFeatureParts;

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

function droppedReporter(trans: TranslationBundle) {
  return onceDropped(count =>
    Notification.warning(
      trans._n(
        '%1 palette entry in the settings is invalid and was ignored.',
        '%1 palette entries in the settings are invalid and were ignored.',
        count
      ),
      { autoClose: NOTIFICATION_MS }
    )
  );
}

function createCore(deps: IExtensionDeps): ICoreParts {
  const { app } = deps;
  const trans = (deps.translator ?? nullTranslator).load(TRANSLATION_DOMAIN);
  const reportDropped = droppedReporter(trans);
  const settings = readSettings(deps.settings, reportDropped);
  const registry = new HighlightRegistry(settings);
  const documents = new TrackedDocuments(() => app.shell.currentWidget);
  const base = { trans, reportDropped, registry, documents };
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

export function createParts(deps: IExtensionDeps): ExtensionParts {
  const core = createCore(deps);
  return { ...core, ...createFeatures(deps, core) };
}
