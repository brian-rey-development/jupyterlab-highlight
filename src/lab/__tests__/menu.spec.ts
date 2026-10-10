import { nullTranslator } from '@jupyterlab/translation';
import { CommandRegistry } from '@lumino/commands';
import { ContextMenu, Widget } from '@lumino/widgets';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PALETTE } from '../../core';
import { CommandIds } from '../constants';
import { HighlightMenu } from '../menu';
import { HighlightRegistry } from '../registry';
import { DEFAULT_SETTINGS } from '../settings';

const trans = nullTranslator.load('jupyterlab_highlight');

function setup() {
  const commands = new CommandRegistry();
  const contextMenu = new ContextMenu({ commands });
  const added = vi.spyOn(contextMenu, 'addItem');
  const registry = new HighlightRegistry();
  const release = vi.fn();
  const menu = new HighlightMenu({
    app: { commands, contextMenu },
    registry,
    captures: { release },
    trans
  });
  return { contextMenu, added, registry, release, menu };
}

function lastSubmenu(added: ReturnType<typeof setup>['added']) {
  const [item] = added.mock.calls[added.mock.calls.length - 1];
  if (item.type !== 'submenu' || !item.submenu) {
    throw new Error('expected a submenu');
  }
  return item.submenu;
}

function closeMenu(contextMenu: ContextMenu): void {
  Widget.attach(contextMenu.menu, document.body);
  contextMenu.menu.close();
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('HighlightMenu', () => {
  it('adds one submenu per rendered markdown surface', () => {
    const { added } = setup();
    const selectors = added.mock.calls.map(([item]) => item.selector);
    expect(selectors).toHaveLength(2);
    expect(selectors[0]).toContain('.jp-MarkdownViewer');
    expect(selectors[1]).toContain('.jp-MarkdownCell');
  });

  it('lists a command per color, then the note and removal commands', () => {
    const { added } = setup();
    const submenu = lastSubmenu(added);
    expect(submenu.items.map(i => i.command)).toEqual([
      ...DEFAULT_PALETTE.map(() => CommandIds.highlight),
      '',
      CommandIds.addNote,
      CommandIds.remove
    ]);
    expect(submenu.items[0].args).toEqual({ color: DEFAULT_PALETTE[0].name });
  });

  it('appends actions registered by other extensions', () => {
    const { added, registry } = setup();
    registry.addMenuAction({ command: 'other:go', args: { a: 1 } });
    const { items } = lastSubmenu(added);
    expect(items[items.length - 1]).toMatchObject({
      command: 'other:go',
      args: { a: 1 }
    });
  });

  it('leaves the context menu alone when the setting is off', () => {
    const { added, registry } = setup();
    added.mockClear();
    registry.updateSettings({ ...DEFAULT_SETTINGS, contextMenu: false });
    expect(added).not.toHaveBeenCalled();
  });

  it('releases the held capture right after the context menu closes', () => {
    const { contextMenu, release } = setup();
    closeMenu(contextMenu);
    expect(release).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('cancels a pending release and stops listening when disposed', () => {
    const { contextMenu, release, menu } = setup();
    closeMenu(contextMenu);
    menu.dispose();
    closeMenu(contextMenu);
    vi.runAllTimers();
    expect(release).not.toHaveBeenCalled();
    expect(menu.isDisposed).toBe(true);
    menu.dispose();
  });
});
