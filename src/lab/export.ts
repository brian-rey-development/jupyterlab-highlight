import { Clipboard, Notification } from '@jupyterlab/apputils';
import { PathExt } from '@jupyterlab/coreutils';
import type { TranslationBundle } from '@jupyterlab/translation';
import { IStudyItem, labelOf, studySheet } from '../core';
import type { IHighlightInfo } from '../tokens';
import { confirm, replaceFileText } from './confirm';
import { NOTIFICATION_MS } from './constants';
import type { RenderedHosts } from './hosts';
import {
  ISkippedSource,
  listHighlights,
  skippedNames,
  skippedSources
} from './listing';
import type { IPaletteSource, ISettingsSource } from './settings';
import type { IDocumentAdapter } from './sources';

const SHEET_SUFFIX = '-highlights.md';
const NOT_FOUND = 404;
const MARKER_PREFIX = '<!-- jupyterlab-highlight study sheet of ';
const MARKER_SUFFIX = ' -->';
const DASH = /-/g;

export interface IExporter {
  copy(adapter: IDocumentAdapter): Promise<void>;
  save(adapter: IDocumentAdapter): Promise<void>;
}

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

export interface IExporterDeps extends ISettingsSource, IPaletteSource {
  readonly docManager: IExportHost;
  readonly hosts: RenderedHosts;
  readonly trans: TranslationBundle;
}

interface IBuiltSheet {
  readonly sheet: string;
  readonly skipped: readonly ISkippedSource[];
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

/**
 * First line of a saved sheet, independent of the interface language. The
 * name is percent encoded, dashes included, so it cannot end the comment.
 */
export function sheetMarker(documentPath: string): string {
  const name = encodeURIComponent(PathExt.basename(documentPath));
  return `${MARKER_PREFIX}${name.replace(DASH, '%2D')}${MARKER_SUFFIX}`;
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'response' in error &&
    typeof error.response === 'object' &&
    error.response !== null &&
    'status' in error.response &&
    error.response.status === NOT_FOUND
  );
}

export class StudySheetExporter implements IExporter {
  private readonly _saving = new WeakSet<IDocumentAdapter>();

  constructor(private readonly _deps: IExporterDeps) {}

  async copy(adapter: IDocumentAdapter): Promise<void> {
    const { trans } = this._deps;
    try {
      const { sheet, skipped } = this._build(adapter);
      Clipboard.copyToSystem(sheet);
      this._notify(trans.__('Study sheet copied to the clipboard.'));
      this._warnSkipped(adapter, skipped);
    } catch (error) {
      this._fail(trans.__('Could not copy the study sheet.'), error);
    }
  }

  async save(adapter: IDocumentAdapter): Promise<void> {
    if (this._saving.has(adapter)) {
      return;
    }
    this._saving.add(adapter);
    try {
      await this._save(adapter);
    } catch (error) {
      const message = this._deps.trans.__('Could not save the study sheet.');
      this._fail(message, error);
    } finally {
      this._saving.delete(adapter);
    }
  }

  sheetFor(adapter: IDocumentAdapter): string {
    return this._build(adapter).sheet;
  }

  private _build(adapter: IDocumentAdapter): IBuiltSheet {
    const { trans, hosts } = this._deps;
    const defaultColor = this._deps.settings().defaultColor;
    const items = listHighlights(adapter, defaultColor, hosts).map(info =>
      this._item(adapter, info)
    );
    const skipped = skippedSources(adapter, hosts);
    const sheet = studySheet({
      title: this._title(adapter),
      defaultColor,
      items,
      emptyText: trans.__('This document has no highlights yet.')
    });
    const note = this._skippedText(adapter, skipped);
    return { sheet: note ? `${sheet}\n> ${note}\n` : sheet, skipped };
  }

  private _skippedText(
    adapter: IDocumentAdapter,
    skipped: readonly ISkippedSource[]
  ): string | null {
    if (skipped.length === 0) {
      return null;
    }
    const { trans } = this._deps;
    const names = skippedNames(trans, adapter.isNotebook, skipped);
    return trans._n(
      '%1 section was too large to analyze and is missing from this sheet (%2).',
      '%1 sections were too large to analyze and are missing from this sheet (%2).',
      skipped.length,
      names
    );
  }

  private _warnSkipped(
    adapter: IDocumentAdapter,
    skipped: readonly ISkippedSource[]
  ): void {
    const text = this._skippedText(adapter, skipped);
    if (text) {
      Notification.warning(text, { autoClose: NOTIFICATION_MS });
    }
  }

  private _item(adapter: IDocumentAdapter, info: IHighlightInfo): IStudyItem {
    return {
      markdown: info.markdown,
      color: info.color,
      label: labelOf(this._deps.palette(), info.color),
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
    const { sheet, skipped } = this._build(adapter);
    await docManager.services.contents.save(path, {
      type: 'file',
      format: 'text',
      content: `${sheetMarker(adapter.path)}\n${sheet}`
    });
    docManager.openOrReveal(path);
    this._notify(trans.__('Study sheet saved to %1.', path));
    this._warnSkipped(adapter, skipped);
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
    const text = replaceFileText(this._deps.trans, path);
    return (await confirm(text)) ? path : null;
  }

  private async _exists(path: string): Promise<boolean> {
    const { contents } = this._deps.docManager.services;
    try {
      await contents.get(path, { content: false });
      return true;
    } catch (error) {
      if (isNotFound(error)) {
        return false;
      }
      throw error;
    }
  }

  private async _isSheetOf(
    path: string,
    adapter: IDocumentAdapter
  ): Promise<boolean> {
    const { contents } = this._deps.docManager.services;
    const { content } = await contents.get(path, {
      content: true,
      type: 'file',
      format: 'text'
    });
    return (
      typeof content === 'string' &&
      content.startsWith(sheetMarker(adapter.path))
    );
  }

  private _title(adapter: IDocumentAdapter): string {
    const name = PathExt.basename(adapter.path);
    return this._deps.trans.__('Highlights of %1', name);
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
