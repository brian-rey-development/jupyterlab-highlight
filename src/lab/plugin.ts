/* eslint-disable jupyter/prefer-lazy-imports -- activation needs these modules at once */
import {
  ILayoutRestorer,
  JupyterFrontEnd,
  JupyterFrontEndPlugin
} from '@jupyterlab/application';
import { ICommandPalette } from '@jupyterlab/apputils';
import { IDocumentManager } from '@jupyterlab/docmanager';
import { IMarkdownViewerTracker } from '@jupyterlab/markdownviewer';
import { INotebookTracker } from '@jupyterlab/notebook';
import { IRenderMimeRegistry } from '@jupyterlab/rendermime';
import { ISettingRegistry } from '@jupyterlab/settingregistry';
import { ITranslator } from '@jupyterlab/translation';
import { DisposableDelegate, IDisposable } from '@lumino/disposable';
import type { Widget } from '@lumino/widgets';
import { registerPanelCommand } from './commands';
import { PANEL_ID, PANEL_PLUGIN_ID, PLUGIN_ID } from './constants';
import type { TrackedDocuments } from './documents';
import { HighlightExtension, IExtensionDeps } from './extension';
import { highlightIcon } from './icons';
import { HighlightPanel } from './panel';
import type { IDocumentAdapter } from './sources';
import { IHighlightRegistry } from '../tokens';

const PANEL_RANK = 650;

type Extensions = WeakMap<JupyterFrontEnd, HighlightExtension>;

type Plugins = [
  JupyterFrontEndPlugin<IHighlightRegistry>,
  JupyterFrontEndPlugin<void>
];

function extensionOf(
  extensions: Extensions,
  app: JupyterFrontEnd
): HighlightExtension {
  const extension = extensions.get(app);
  if (!extension) {
    throw new Error(
      `${PLUGIN_ID} must be activated before ${PANEL_PLUGIN_ID}.`
    );
  }
  return extension;
}

function showWidget(
  documents: TrackedDocuments,
  panel: HighlightPanel,
  widget: Widget | null
): void {
  const adapter = widget ? documents.adapterOf(widget) : null;
  if (adapter) {
    panel.setAdapter(adapter);
  }
}

function followActiveDocument(
  app: JupyterFrontEnd,
  extension: HighlightExtension,
  panel: HighlightPanel
): IDisposable {
  const { documents } = extension;
  const show = (widget: Widget | null): void =>
    showWidget(documents, panel, widget);
  const onCurrent = (_: unknown, args: { newValue: Widget | null }): void =>
    show(args.newValue);
  const onAdded = (_: unknown, { widget }: IDocumentAdapter): void =>
    show(widget === app.shell.currentWidget ? widget : null);
  const onRemoved = (): void => panel.setAdapter(documents.current());
  show(app.shell.currentWidget);
  app.shell.currentChanged?.connect(onCurrent);
  documents.added.connect(onAdded);
  documents.removed.connect(onRemoved);
  return new DisposableDelegate(() => {
    app.shell.currentChanged?.disconnect(onCurrent);
    documents.added.disconnect(onAdded);
    documents.removed.disconnect(onRemoved);
  });
}

function createPanel(
  extension: HighlightExtension,
  registry: IHighlightRegistry
): HighlightPanel {
  const panel = new HighlightPanel({
    actions: extension.actions,
    trans: extension.trans,
    settings: () => extension.registry.settings,
    palette: () => registry.palette,
    paletteChanged: registry.paletteChanged,
    exporter: extension.exporter
  });
  panel.title.icon = highlightIcon;
  return panel;
}

type MainArgs = [
  IRenderMimeRegistry,
  ISettingRegistry,
  IDocumentManager,
  ITranslator | null,
  ICommandPalette | null,
  IMarkdownViewerTracker | null,
  INotebookTracker | null
];

const PANEL_DESCRIPTION =
  'Sidebar listing the highlights and notes of a document.';
const MAIN_DESCRIPTION =
  'Highlight markdown in color and attach notes, in notebooks and markdown files.';

function extensionDeps(
  app: JupyterFrontEnd,
  args: MainArgs,
  settings: ISettingRegistry.ISettings
): IExtensionDeps {
  const [rendermime, , docManager, translator, palette] = args;
  const [, , , , , markdownTracker, notebookTracker] = args;
  return {
    app,
    rendermime,
    settings,
    docManager,
    translator,
    palette,
    markdownTracker,
    notebookTracker
  };
}

async function activateMain(
  extensions: Extensions,
  app: JupyterFrontEnd,
  args: MainArgs
): Promise<IHighlightRegistry> {
  const settings = await args[1].load(PLUGIN_ID);
  const extension = new HighlightExtension(extensionDeps(app, args, settings));
  extensions.set(app, extension);
  return extension.registry;
}

function mainPlugin(
  extensions: Extensions
): JupyterFrontEndPlugin<IHighlightRegistry> {
  return {
    id: PLUGIN_ID,
    description: MAIN_DESCRIPTION,
    autoStart: true,
    provides: IHighlightRegistry,
    requires: [IRenderMimeRegistry, ISettingRegistry, IDocumentManager],
    optional: [
      ITranslator,
      ICommandPalette,
      IMarkdownViewerTracker,
      INotebookTracker
    ],
    activate: (app: JupyterFrontEnd, ...args: MainArgs) =>
      activateMain(extensions, app, args),
    deactivate: (app: JupyterFrontEnd) => {
      extensions.get(app)?.dispose();
      extensions.delete(app);
    }
  };
}

type PanelArgs = [
  IHighlightRegistry,
  ICommandPalette | null,
  ILayoutRestorer | null
];

function activatePanel(
  extension: HighlightExtension,
  app: JupyterFrontEnd,
  [registry, palette, restorer]: PanelArgs
): IDisposable {
  const panel = createPanel(extension, registry);
  app.shell.add(panel, 'right', { rank: PANEL_RANK });
  restorer?.add(panel, PANEL_ID);
  const { trans } = extension;
  const commands = registerPanelCommand({ app, trans, panel, palette });
  const follow = followActiveDocument(app, extension, panel);
  return new DisposableDelegate(() => {
    follow.dispose();
    commands.dispose();
    panel.dispose();
  });
}

function panelPlugin(extensions: Extensions): JupyterFrontEndPlugin<void> {
  const panels = new WeakMap<JupyterFrontEnd, IDisposable>();
  return {
    id: PANEL_PLUGIN_ID,
    description: PANEL_DESCRIPTION,
    autoStart: true,
    requires: [IHighlightRegistry],
    optional: [ICommandPalette, ILayoutRestorer],
    activate: (app: JupyterFrontEnd, ...args: PanelArgs) => {
      const extension = extensionOf(extensions, app);
      panels.set(app, activatePanel(extension, app, args));
    },
    deactivate: (app: JupyterFrontEnd) => {
      panels.get(app)?.dispose();
      panels.delete(app);
    }
  };
}

/** Plugins sharing one `WeakMap`, so each application owns its own extension. */
export function createPlugins(): Plugins {
  const extensions = new WeakMap<JupyterFrontEnd, HighlightExtension>();
  return [mainPlugin(extensions), panelPlugin(extensions)];
}
