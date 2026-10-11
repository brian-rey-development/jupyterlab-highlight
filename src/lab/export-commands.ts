import type { JupyterFrontEnd } from '@jupyterlab/application';
import type { TranslationBundle } from '@jupyterlab/translation';
import { CommandIds } from './constants';
import type { TrackedDocuments } from './documents';
import type { IExporter } from './export';
import type { RenderedHosts } from './hosts';
import { hasAnyHighlight } from './listing';
import { safely } from './safely';
import type { IDocumentAdapter } from './sources';

export type CommandOptions = Parameters<
  JupyterFrontEnd['commands']['addCommand']
>[1];

export interface IExportCommandDeps {
  readonly hosts: RenderedHosts;
  readonly exporter: IExporter;
  readonly documents: Pick<TrackedDocuments, 'current'>;
  readonly trans: TranslationBundle;
}

interface IExportText {
  readonly label: string;
  readonly caption: string;
}

function hasHighlights(deps: IExportCommandDeps): boolean {
  return safely(() => {
    const adapter = deps.documents.current();
    return adapter !== null && hasAnyHighlight(adapter, deps.hosts);
  }, false);
}

function exportCommand(
  deps: IExportCommandDeps,
  text: IExportText,
  run: (adapter: IDocumentAdapter) => Promise<void>
): CommandOptions {
  const empty = deps.trans.__('This document has no highlights yet.');
  return {
    label: text.label,
    caption: () => (hasHighlights(deps) ? text.caption : empty),
    isEnabled: () => hasHighlights(deps),
    execute: async () => {
      const adapter = deps.documents.current();
      if (adapter) {
        await run(adapter);
      }
    }
  };
}

export function exportCommands(
  deps: IExportCommandDeps
): [string, CommandOptions][] {
  const { trans, exporter } = deps;
  const copy: IExportText = {
    label: trans.__('Copy Study Sheet to Clipboard'),
    caption: trans.__('Copy the highlights of this document as a sheet')
  };
  const save: IExportText = {
    label: trans.__('Save Study Sheet as Markdown'),
    caption: trans.__('Save the highlights of this document as a file')
  };
  return [
    [
      CommandIds.exportClipboard,
      exportCommand(deps, copy, a => exporter.copy(a))
    ],
    [CommandIds.exportFile, exportCommand(deps, save, a => exporter.save(a))]
  ];
}
