import {
  Clipboard,
  Dialog,
  Notification,
  showDialog
} from '@jupyterlab/apputils';
import { PathExt } from '@jupyterlab/coreutils';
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

/** The slice of the document manager the exporter needs. */
export interface IExportHost {
  openOrReveal(path: string): unknown;
  readonly services: {
    readonly contents: {
      get(
        path: string,
        options: { content: boolean; type?: 'file'; format?: 'text' }
      ): Promise<{ content?: unknown }>;
      save(
        path: string,
        options: { type: 'file'; format: 'text'; content: string }
      ): Promise<unknown>;
    };
  };
}

export interface IExporterDeps {
  readonly docManager: IExportHost;
  readonly trans: TranslationBundle;
  settings(): IHighlightSettings;
  palette(): readonly IPaletteEntry[];
}

/**
 * Where the study sheet of a document goes. The qualified form adds the
 * source extension, so `notes.md` and `notes.ipynb` do not share a file.
 */
export function sheetPath(documentPath: string, qualified = false): string {
  const extension = PathExt.extname(documentPath);
  const stem = PathExt.basename(documentPath, extension);
  const tag = qualified ? `-${extension.slice(1)}` : '';
  const name = `${stem}${tag}${SHEET_SUFFIX}`;
  return PathExt.join(PathExt.dirname(documentPath), name);
}

export class StudySheetExporter implements IExporter {
  constructor(private readonly _deps: IExporterDeps) {}

  async copy(adapter: IDocumentAdapter): Promise<void> {
    const { trans } = this._deps;
    try {
      Clipboard.copyToSystem(this.sheetFor(adapter));
      this._notify(trans.__('Highlights copied to the clipboard.'));
    } catch (error) {
      this._fail(trans.__('Could not copy the highlights.'), error);
    }
  }

  async save(adapter: IDocumentAdapter): Promise<void> {
    try {
      await this._save(adapter);
    } catch (error) {
      const message = this._deps.trans.__('Could not save the highlights.');
      this._fail(message, error);
    }
  }

  sheetFor(adapter: IDocumentAdapter): string {
    const { trans } = this._deps;
    const defaultColor = this._deps.settings().defaultColor;
    const items = listHighlights(adapter, defaultColor).map(info =>
      this._item(adapter, info)
    );
    return studySheet({
      title: this._title(adapter),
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

  private async _save(adapter: IDocumentAdapter): Promise<void> {
    const { docManager, trans } = this._deps;
    const path = await this._target(adapter);
    if (path === null) {
      return;
    }
    await docManager.services.contents.save(path, {
      type: 'file',
      format: 'text',
      content: this.sheetFor(adapter)
    });
    docManager.openOrReveal(path);
    this._notify(trans.__('Highlights saved to %1.', path));
  }

  private async _target(adapter: IDocumentAdapter): Promise<string | null> {
    const plain = sheetPath(adapter.path);
    if (!(await this._exists(plain))) {
      return plain;
    }
    const ours = await this._isSheetOf(plain, adapter);
    const path = ours ? plain : sheetPath(adapter.path, true);
    if (path !== plain && !(await this._exists(path))) {
      return path;
    }
    return (await this._confirmReplace(path)) ? path : null;
  }

  private async _exists(path: string): Promise<boolean> {
    const { contents } = this._deps.docManager.services;
    try {
      await contents.get(path, { content: false });
      return true;
    } catch {
      return false;
    }
  }

  private async _isSheetOf(
    path: string,
    adapter: IDocumentAdapter
  ): Promise<boolean> {
    const { contents } = this._deps.docManager.services;
    const found = await contents.get(path, {
      content: true,
      type: 'file',
      format: 'text'
    });
    const { content } = found;
    return (
      typeof content === 'string' && content.startsWith(this._heading(adapter))
    );
  }

  private _heading(adapter: IDocumentAdapter): string {
    return `# ${this._title(adapter)}`;
  }

  private _title(adapter: IDocumentAdapter): string {
    const name = PathExt.basename(adapter.path);
    return this._deps.trans.__('Highlights of %1', name);
  }

  private async _confirmReplace(path: string): Promise<boolean> {
    const { trans } = this._deps;
    const result = await showDialog({
      title: trans.__('Replace existing file?'),
      body: trans.__('%1 already exists. Replace it with the new sheet?', path),
      buttons: [
        Dialog.cancelButton(),
        Dialog.warnButton({ label: trans.__('Replace') })
      ]
    });
    return result.button.accept;
  }

  private _fail(message: string, error: unknown): void {
    const reason = error instanceof Error ? error.message : String(error);
    const detail = this._deps.trans.__('%1 %2', message, reason);
    Notification.error(detail, { autoClose: NOTIFICATION_MS });
  }

  private _notify(message: string): void {
    Notification.success(message, { autoClose: NOTIFICATION_MS });
  }
}
