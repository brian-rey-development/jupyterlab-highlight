import type { JupyterFrontEnd } from '@jupyterlab/application';
import type { ICommandPalette } from '@jupyterlab/apputils';
import type { TranslationBundle } from '@jupyterlab/translation';
import type { ReadonlyPartialJSONObject } from '@lumino/coreutils';
import { DisposableSet, IDisposable } from '@lumino/disposable';
import type { Widget } from '@lumino/widgets';
import { labelOf } from '../core';
import type { HighlightActions } from './actions';
import type { ICaptureReader } from './captures';
import { CommandIds } from './constants';
import {
  CommandOptions,
  exportCommands,
  IExportCommandDeps
} from './export-commands';
import { Problem, problemMessage } from './messages';
import type { NotePopover } from './popover';
import type { HighlightRegistry } from './registry';
import { refusalOf } from './refusal';
import { ICapture, noteTarget } from './selection';

export interface ICommandDeps extends IExportCommandDeps {
  readonly app: Pick<JupyterFrontEnd, 'commands'>;
  readonly colors: Pick<HighlightRegistry, 'palette' | 'defaultColor'>;
  readonly captures: ICaptureReader;
  readonly actions: Pick<
    HighlightActions,
    'highlight' | 'remove' | 'notify' | 'notifyFailure'
  >;
  readonly popover: Pick<NotePopover, 'openMark' | 'openPending'>;
  readonly palette: ICommandPalette | null;
}

export function unusableReason(capture: ICapture | null): Problem | null {
  if (capture === null || capture.segments.length === 0) {
    return capture?.failure ?? 'no-selection';
  }
  return refusalOf(
    capture.adapter,
    capture.segments.map(s => s.source)
  );
}

function isUsable(capture: ICapture | null): capture is ICapture {
  return unusableReason(capture) === null;
}

function touchesHighlight(capture: ICapture | null): boolean {
  return isUsable(capture) && capture.segments.some(s => s.touched.length > 0);
}

function touchesNote(capture: ICapture | null): boolean {
  return (
    isUsable(capture) &&
    capture.segments.some(s =>
      s.touched.some(i => s.analysis.highlights[i]?.note)
    )
  );
}

function editsExistingNote(capture: ICapture | null): boolean {
  return (
    isUsable(capture) &&
    noteTarget(capture) === 'edit-mark' &&
    touchesNote(capture)
  );
}

function colorOf(deps: ICommandDeps, args: ReadonlyPartialJSONObject): string {
  const { palette, defaultColor } = deps.colors;
  const wanted = args.color;
  const known = palette.some(entry => entry.name === wanted);
  return typeof wanted === 'string' && known ? wanted : defaultColor;
}

function colorLabel(
  deps: ICommandDeps,
  args: ReadonlyPartialJSONObject
): string {
  if (typeof args.color !== 'string') {
    return deps.trans.__('Highlight Selection');
  }
  return labelOf(deps.colors.palette, args.color);
}

async function guarded(
  deps: ICommandDeps,
  task: () => Promise<unknown>
): Promise<void> {
  try {
    await task();
  } catch (error) {
    deps.actions.notifyFailure(error);
  }
}

function caption(deps: ICommandDeps, usual: string): string {
  const reason = unusableReason(deps.captures.active());
  return reason ? problemMessage(deps.trans, reason) : usual;
}

function highlightCommand(deps: ICommandDeps): CommandOptions {
  const { trans, actions, captures } = deps;
  return {
    label: args => colorLabel(deps, args),
    caption: () => caption(deps, trans.__('Highlight the selected text')),
    isVisible: () => captures.active() !== null,
    isEnabled: () => isUsable(captures.active()),
    execute: args =>
      guarded(deps, async () => {
        const capture = captures.take();
        if (capture) {
          await actions.highlight(capture, colorOf(deps, args));
          return;
        }
        actions.notify('no-selection');
      })
  };
}

function editedMark(deps: ICommandDeps, capture: ICapture): HTMLElement | null {
  const [segment] = capture.segments;
  const host = segment?.source.host();
  const state = host ? deps.hosts.get(host) : undefined;
  return state?.marks[segment.touched[0]] ?? null;
}

function openTarget(deps: ICommandDeps, capture: ICapture): void {
  const target = noteTarget(capture);
  if (target === 'conflict') {
    deps.actions.notify('conflicting-notes');
    return;
  }
  const mark = target === 'edit-mark' ? editedMark(deps, capture) : null;
  if (mark) {
    deps.popover.openMark(capture.adapter, mark);
    return;
  }
  deps.popover.openPending(capture);
}

function openNote(deps: ICommandDeps, capture: ICapture | null): void {
  if (!capture) {
    deps.actions.notify('no-selection');
    return;
  }
  if (capture.failure) {
    deps.actions.notify(capture.failure);
    return;
  }
  openTarget(deps, capture);
}

function addNoteCommand(deps: ICommandDeps): CommandOptions {
  const { trans, captures } = deps;
  return {
    label: () =>
      editsExistingNote(captures.active())
        ? trans.__('Edit Note')
        : trans.__('Add Note'),
    caption: () =>
      caption(deps, trans.__('Add or edit the note of a highlight')),
    isVisible: () => captures.active() !== null,
    isEnabled: () => isUsable(captures.active()),
    execute: () => openNote(deps, captures.take())
  };
}

function removeCommand(deps: ICommandDeps): CommandOptions {
  const { captures } = deps;
  const present = (): boolean => touchesHighlight(captures.active());
  return {
    label: deps.trans.__('Remove Highlight'),
    caption: deps.trans.__('Remove the highlight under the selection'),
    isVisible: present,
    isEnabled: present,
    execute: () =>
      guarded(deps, async () => {
        const capture = captures.take();
        if (capture) {
          await deps.actions.remove(capture);
          return;
        }
        deps.actions.notify('no-highlight');
      })
  };
}

function definitions(deps: ICommandDeps): [string, CommandOptions][] {
  return [
    [CommandIds.highlight, highlightCommand(deps)],
    [CommandIds.addNote, addNoteCommand(deps)],
    [CommandIds.remove, removeCommand(deps)],
    ...exportCommands(deps)
  ];
}

const PALETTE_COMMANDS: readonly string[] = [
  CommandIds.highlight,
  CommandIds.addNote,
  CommandIds.remove,
  CommandIds.exportClipboard,
  CommandIds.exportFile
];

function addToPalette(
  deps: Pick<ICommandDeps, 'palette' | 'trans'>,
  commands: readonly string[],
  owned: DisposableSet
): void {
  const { palette, trans } = deps;
  if (!palette) {
    return;
  }
  commands.forEach(command =>
    owned.add(palette.addItem({ command, category: trans.__('Highlight') }))
  );
}

export function registerCommands(deps: ICommandDeps): IDisposable {
  const owned = new DisposableSet();
  definitions(deps).forEach(([id, options]) =>
    owned.add(deps.app.commands.addCommand(id, options))
  );
  addToPalette(deps, PALETTE_COMMANDS, owned);
  return owned;
}

export interface IPanelCommandDeps {
  readonly app: JupyterFrontEnd;
  readonly trans: TranslationBundle;
  readonly panel: Widget;
  readonly palette: ICommandPalette | null;
}

export function registerPanelCommand(deps: IPanelCommandDeps): IDisposable {
  const { app, trans, panel } = deps;
  const owned = new DisposableSet();
  owned.add(
    app.commands.addCommand(CommandIds.togglePanel, {
      label: trans.__('Show Highlights Panel'),
      caption: trans.__('Show the list of highlights of the current document'),
      describedBy: { args: { type: 'object', properties: {} } },
      isToggled: () => panel.isVisible,
      execute: () => app.shell.activateById(panel.id)
    })
  );
  addToPalette(deps, [CommandIds.togglePanel], owned);
  return owned;
}
