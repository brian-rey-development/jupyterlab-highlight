import { ServerConnection } from '@jupyterlab/services';
import { nullTranslator } from '@jupyterlab/translation';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PALETTE, MAX_ANALYZE_LENGTH } from '../../core';
import { RenderedHosts } from '../hosts';
import {
  IExportHost,
  sheetMarker,
  sheetPath,
  StudySheetExporter
} from '../export';
import { DEFAULT_SETTINGS } from '../settings';
import { fakeAdapter, fakeSource } from './fakes';

const mocks = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
  copy: vi.fn(),
  showDialog: vi.fn()
}));

vi.mock('@jupyterlab/apputils', () => ({
  Notification: {
    success: mocks.success,
    error: mocks.error,
    warning: mocks.warning
  },
  Clipboard: { copyToSystem: mocks.copy },
  showDialog: mocks.showDialog,
  Dialog: { cancelButton: () => ({}), warnButton: () => ({}) }
}));

const trans = nullTranslator.load('jupyterlab_highlight');

function responseError(status: number): Error {
  const response = new Response(null, { status });
  return new ServerConnection.ResponseError(response, `status ${status}`);
}

function host(
  files: Map<string, string>,
  failSave = false,
  failGet: Error | null = null
): IExportHost {
  return {
    openOrReveal: vi.fn(),
    services: {
      contents: {
        get: async (path, options) => {
          if (failGet) {
            throw failGet;
          }
          const content = files.get(path);
          if (content === undefined) {
            throw responseError(404);
          }
          return options.content ? { content } : {};
        },
        save: async (path, options) => {
          if (failSave) {
            throw new Error('forbidden');
          }
          files.set(path, options.content);
        }
      }
    }
  };
}

function exporter(docManager: IExportHost) {
  return new StudySheetExporter({
    docManager,
    trans,
    hosts: new RenderedHosts(() => undefined),
    settings: () => DEFAULT_SETTINGS,
    palette: () => DEFAULT_PALETTE
  });
}

const notes = () => fakeAdapter([fakeSource('==x==')], { path: 'a/notes.md' });

beforeEach(() => {
  Object.values(mocks).forEach(mock => mock.mockReset());
});

describe('sheetPath', () => {
  it('puts the sheet next to the document', () => {
    expect(sheetPath('a/b/notes.md')).toBe('a/b/notes-highlights.md');
    expect(sheetPath('notes.ipynb')).toBe('notes-highlights.md');
  });

  it('keeps the source extension in the qualified form', () => {
    expect(sheetPath('a/notes.ipynb', true)).toBe(
      'a/notes-ipynb-highlights.md'
    );
    expect(sheetPath('a/notes.md', true)).toBe('a/notes-md-highlights.md');
  });
});

describe('StudySheetExporter.save', () => {
  it('creates the sheet and opens it', async () => {
    const files = new Map<string, string>();
    const docManager = host(files);
    await exporter(docManager).save(notes());
    expect(files.get('a/notes-highlights.md')).toContain(
      '# Highlights of notes.md'
    );
    expect(docManager.openOrReveal).toHaveBeenCalledWith(
      'a/notes-highlights.md'
    );
    expect(mocks.showDialog).not.toHaveBeenCalled();
  });

  it('writes the language independent marker as the first line', async () => {
    const files = new Map<string, string>();
    await exporter(host(files)).save(notes());
    const saved = files.get('a/notes-highlights.md') ?? '';
    expect(saved.startsWith(sheetMarker('a/notes.md'))).toBe(true);
    expect(saved.split('\n')[0]).toBe(
      '<!-- jupyterlab-highlight study sheet of notes.md -->'
    );
  });

  it('cannot end the marker comment through the file name', () => {
    expect(sheetMarker('a/x-->y.md')).not.toContain('-->y');
    expect(sheetMarker('a/x--y.md')).not.toContain('--y');
  });

  it('replaces its own earlier sheet only after confirmation', async () => {
    const own = `${sheetMarker('a/notes.md')}\n# Anything\n`;
    const files = new Map([['a/notes-highlights.md', own]]);
    mocks.showDialog.mockResolvedValue({ button: { accept: false } });
    await exporter(host(files)).save(notes());
    expect(files.get('a/notes-highlights.md')).toBe(own);
    mocks.showDialog.mockResolvedValue({ button: { accept: true } });
    await exporter(host(files)).save(notes());
    expect(files.get('a/notes-highlights.md')).toContain('==x==');
  });

  it('asks even when the user edited its own sheet, with Cancel as default', async () => {
    const edited = `${sheetMarker('a/notes.md')}\n# My own rewrite\n`;
    const files = new Map([['a/notes-highlights.md', edited]]);
    mocks.showDialog.mockResolvedValue({ button: { accept: false } });
    await exporter(host(files)).save(notes());
    expect(mocks.showDialog).toHaveBeenCalledWith(
      expect.objectContaining({ defaultButton: 0 })
    );
    expect(files.get('a/notes-highlights.md')).toBe(edited);
  });

  it('writes next to a sheet of another document instead of over it', async () => {
    const other = `${sheetMarker('a/notes.ipynb')}\n# Anything\n`;
    const files = new Map([['a/notes-highlights.md', other]]);
    await exporter(host(files)).save(notes());
    expect(files.get('a/notes-highlights.md')).toBe(other);
    expect(files.get('a/notes-md-highlights.md')).toContain('==x==');
    expect(mocks.showDialog).not.toHaveBeenCalled();
  });

  it('does not overwrite an unrelated file', async () => {
    const files = new Map([['a/notes-highlights.md', 'my own text']]);
    await exporter(host(files)).save(notes());
    expect(files.get('a/notes-highlights.md')).toBe('my own text');
  });

  it('treats only a 404 as an absent sheet', async () => {
    const files = new Map<string, string>();
    await exporter(host(files, false, responseError(500))).save(notes());
    expect(files.size).toBe(0);
    expect(mocks.error).toHaveBeenCalledTimes(1);
    await exporter(host(files, false, responseError(403))).save(notes());
    expect(files.size).toBe(0);
    expect(mocks.error).toHaveBeenCalledTimes(2);
  });

  it('does not treat a network failure as an absent sheet', async () => {
    const files = new Map<string, string>();
    await exporter(host(files, false, new TypeError('offline'))).save(notes());
    expect(files.size).toBe(0);
    expect(mocks.error).toHaveBeenCalledTimes(1);
  });

  it('raises one dialog when saving is triggered twice', async () => {
    const own = `${sheetMarker('a/notes.md')}\n`;
    const files = new Map([['a/notes-highlights.md', own]]);
    let accept: (value: { button: { accept: boolean } }) => void = () =>
      undefined;
    mocks.showDialog.mockReturnValue(
      new Promise(resolve => {
        accept = resolve;
      })
    );
    const target = exporter(host(files));
    const adapter = notes();
    const first = target.save(adapter);
    const second = target.save(adapter);
    await vi.waitFor(() => expect(mocks.showDialog).toHaveBeenCalled());
    accept({ button: { accept: false } });
    await Promise.all([first, second]);
    expect(mocks.showDialog).toHaveBeenCalledTimes(1);
  });

  it('reports a failed save', async () => {
    await exporter(host(new Map(), true)).save(notes());
    expect(mocks.error).toHaveBeenCalledTimes(1);
    expect(mocks.success).not.toHaveBeenCalled();
  });
});

describe('StudySheetExporter skipped sources', () => {
  const huge = () =>
    fakeAdapter([fakeSource(`==x== ${'a'.repeat(MAX_ANALYZE_LENGTH)}`)], {
      path: 'a/big.md'
    });

  it('notes the omission in the sheet and warns once on save', async () => {
    const files = new Map<string, string>();
    await exporter(host(files)).save(huge());
    expect(files.get('a/big-highlights.md')).toContain('too large to analyze');
    expect(mocks.warning).toHaveBeenCalledTimes(1);
  });

  it('names the document for a file and the cells for a notebook', async () => {
    await exporter(host(new Map())).copy(huge());
    expect(mocks.copy).toHaveBeenCalledWith(
      expect.stringContaining('(the document)')
    );
    mocks.copy.mockClear();
    const big = `==x== ${'a'.repeat(MAX_ANALYZE_LENGTH)}`;
    const notebook = fakeAdapter(
      [
        fakeSource('==a==', 0, true),
        fakeSource(big, 1, true),
        fakeSource(big, 2, true)
      ],
      { path: 'a/nb.ipynb', isNotebook: true }
    );
    await exporter(host(new Map())).copy(notebook);
    expect(mocks.copy).toHaveBeenCalledWith(
      expect.stringContaining(
        '2 sections were too large to analyze and are missing from this sheet (Cell 2, Cell 3).'
      )
    );
  });

  it('warns once on copy too', async () => {
    await exporter(host(new Map())).copy(huge());
    expect(mocks.copy).toHaveBeenCalledWith(
      expect.stringContaining('too large to analyze')
    );
    expect(mocks.warning).toHaveBeenCalledTimes(1);
  });

  it('stays quiet when nothing was skipped', async () => {
    await exporter(host(new Map())).copy(notes());
    expect(mocks.warning).not.toHaveBeenCalled();
  });
});

describe('StudySheetExporter.copy', () => {
  it('copies the sheet and confirms', async () => {
    await exporter(host(new Map())).copy(notes());
    expect(mocks.copy).toHaveBeenCalledWith(expect.stringContaining('==x=='));
    expect(mocks.success).toHaveBeenCalledTimes(1);
  });

  it('reports a clipboard failure', async () => {
    mocks.copy.mockImplementation(() => {
      throw new Error('denied');
    });
    await exporter(host(new Map())).copy(notes());
    expect(mocks.error).toHaveBeenCalledTimes(1);
    expect(mocks.success).not.toHaveBeenCalled();
  });
});
