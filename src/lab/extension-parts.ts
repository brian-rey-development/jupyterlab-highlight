import type { JupyterFrontEnd } from '@jupyterlab/application';
import { ICommandPalette, Notification } from '@jupyterlab/apputils';
import type { IDocumentManager } from '@jupyterlab/docmanager';
import type { IMarkdownViewerTracker } from '@jupyterlab/markdownviewer';
import type { INotebookTracker } from '@jupyterlab/notebook';
import type { IRenderMimeRegistry } from '@jupyterlab/rendermime';
import type { ISettingRegistry } from '@jupyterlab/settingregistry';
import {
  ITranslator,
  nullTranslator,
  TranslationBundle
} from '@jupyterlab/translation';
import type { IHighlightColor } from '../tokens';
import { HighlightActions } from './actions';
import { AnalysisCache } from './analysis';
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

interface ILiveParts {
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

export type ExtensionParts = IBaseParts & ILiveParts & IFeatureParts;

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

function createLive(deps: IExtensionDeps, base: IBaseParts): ILiveParts {
  const { trans, registry, documents } = base;
  const decorate = createMarkDecorator({
    trans,
    palette: () => registry.palette,
    defaultColor: () => registry.defaultColor
  });
  const hosts = new RenderedHosts(decorate, new AnalysisCache());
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

function createBase(deps: IExtensionDeps): IBaseParts {
  const { app } = deps;
  const trans = (deps.translator ?? nullTranslator).load(TRANSLATION_DOMAIN);
  const reportDropped = droppedReporter(trans);
  const settings = readSettings(deps.settings, reportDropped);
  const registry = new HighlightRegistry(settings);
  const documents = new TrackedDocuments(() => app.shell.currentWidget);
  return { trans, reportDropped, registry, documents };
}

function createExporter(
  deps: IExtensionDeps,
  base: IBaseParts,
  live: ILiveParts
): StudySheetExporter {
  const { trans, registry } = base;
  const { hosts } = live;
  return new StudySheetExporter({
    docManager: deps.docManager,
    hosts,
    trans,
    settings: () => registry.settings,
    palette: () => registry.palette
  });
}

function createActions(
  deps: IExtensionDeps,
  base: IBaseParts,
  live: ILiveParts
): HighlightActions {
  const { registry } = base;
  return new HighlightActions({
    rendermime: deps.rendermime,
    trans: base.trans,
    settings: () => registry.settings,
    analyses: live.hosts.analyses,
    emit: change => registry.emit(change)
  });
}

function createFeatures(
  deps: IExtensionDeps,
  base: IBaseParts,
  live: ILiveParts
): IFeatureParts {
  const { trans, registry } = base;
  const { hosts } = live;
  const settings = (): IHighlightSettings => registry.settings;
  const palette = (): readonly IHighlightColor[] => registry.palette;
  const actions = createActions(deps, base, live);
  return {
    actions,
    exporter: createExporter(deps, base, live),
    popover: new NotePopover({ actions, hosts, trans, settings, palette }),
    tooltip: new NoteTooltip({ rendermime: deps.rendermime, hosts, settings })
  };
}

export function createParts(deps: IExtensionDeps): ExtensionParts {
  const base = createBase(deps);
  const live = createLive(deps, base);
  return { ...base, ...live, ...createFeatures(deps, base, live) };
}
