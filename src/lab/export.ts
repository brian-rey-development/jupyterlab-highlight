import { Clipboard, Notification } from '@jupyterlab/apputils';
import { PathExt } from '@jupyterlab/coreutils';
import type { IDocumentManager } from '@jupyterlab/docmanager';
import type { TranslationBundle } from '@jupyterlab/translation';
import { IPaletteEntry, IStudyItem, studySheet } from '../core';
import type { IHighlightInfo } from '../tokens';
import { listHighlights } from './listing';
import type { IHighlightSettings } from './settings';
import type { IDocumentAdapter } from './sources';

const SHEET_SUFFIX = '-highlights.md';
const NOTIFICATION_MS = 4000;

export interface IExporter {
  copy(adapter: IDocumentAdapter): Promise<void>;
  save(adapter: IDocumentAdapter): Promise<void>;
}

export interface IExporterDeps {
  readonly docManager: IDocumentManager;
  readonly trans: TranslationBundle;
  settings(): IHighlightSettings;
  palette(): readonly IPaletteEntry[];
}

export function sheetPath(documentPath: string): string {
  const stem = PathExt.basename(documentPath, PathExt.extname(documentPath));
  return PathExt.join(PathExt.dirname(documentPath), `${stem}${SHEET_SUFFIX}`);
}

export class StudySheetExporter implements IExporter {
  constructor(private readonly _deps: IExporterDeps) {}

  async copy(adapter: IDocumentAdapter): Promise<void> {
    Clipboard.copyToSystem(this.sheetFor(adapter));
    this._notify(this._deps.trans.__('Highlights copied to the clipboard.'));
  }

  async save(adapter: IDocumentAdapter): Promise<void> {
    const path = sheetPath(adapter.path);
    const { contents } = this._deps.docManager.services;
    await contents.save(path, {
      type: 'file',
      format: 'text',
      content: this.sheetFor(adapter)
    });
    this._deps.docManager.openOrReveal(path);
    this._notify(this._deps.trans.__('Highlights saved to %1.', path));
  }

  sheetFor(adapter: IDocumentAdapter): string {
    const { trans } = this._deps;
    const defaultColor = this._deps.settings().defaultColor;
    const items = listHighlights(adapter, defaultColor).map(info =>
      this._item(adapter, info)
    );
    return studySheet({
      title: trans.__('Highlights of %1', PathExt.basename(adapter.path)),
      defaultColor,
      items,
      emptyText: trans.__('This document has no highlights yet.')
    });
  }

  private _item(adapter: IDocumentAdapter, info: IHighlightInfo): IStudyItem {
    const entry = this._deps.palette().find(e => e.name === info.color);
    return {
      markdown: info.markdown,
      color: info.color,
      label: entry?.label ?? info.color,
      note: info.note,
      location: adapter.isNotebook
        ? this._deps.trans.__('cell %1', info.sourceIndex + 1)
        : undefined
    };
  }

  private _notify(message: string): void {
    Notification.success(message, { autoClose: NOTIFICATION_MS });
  }
}
