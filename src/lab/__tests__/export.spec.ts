// @vitest-environment jsdom
import './polyfill';
import { nullTranslator } from '@jupyterlab/translation';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PALETTE } from '../../core';
import { IExportHost, sheetPath, StudySheetExporter } from '../export';
import { DEFAULT_SETTINGS } from '../settings';
import { fakeAdapter, fakeSource } from './fakes';

const mocks = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  copy: vi.fn(),
  showDialog: vi.fn()
}));

vi.mock('@jupyterlab/apputils', () => ({
  Notification: { success: mocks.success, error: mocks.error },
  Clipboard: { copyToSystem: mocks.copy },
  showDialog: mocks.showDialog,
  Dialog: { cancelButton: () => ({}), warnButton: () => ({}) }
}));

const trans = nullTranslator.load('jupyterlab_highlight');

function host(files: Map<string, string>, failSave = false): IExportHost {
  return {
    openOrReveal: vi.fn(),
    services: {
      contents: {
        get: async (path, options) => {
          const content = files.get(path);
          if (content === undefined) {
            throw new Error('not found');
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

  it('replaces its own earlier sheet only after confirmation', async () => {
    const files = new Map([
      ['a/notes-highlights.md', '# Highlights of notes.md\n']
    ]);
    mocks.showDialog.mockResolvedValue({ button: { accept: false } });
    await exporter(host(files)).save(notes());
    expect(files.get('a/notes-highlights.md')).toBe(
      '# Highlights of notes.md\n'
    );
    mocks.showDialog.mockResolvedValue({ button: { accept: true } });
    await exporter(host(files)).save(notes());
    expect(files.get('a/notes-highlights.md')).toContain('==x==');
  });

  it('writes next to a sheet of another document instead of over it', async () => {
    const other = '# Highlights of notes.ipynb\n';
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

  it('reports a failed save', async () => {
    await exporter(host(new Map(), true)).save(notes());
    expect(mocks.error).toHaveBeenCalledTimes(1);
    expect(mocks.success).not.toHaveBeenCalled();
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
