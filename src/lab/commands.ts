import type { JupyterFrontEnd } from '@jupyterlab/application';
import type { ICommandPalette } from '@jupyterlab/apputils';
import type { TranslationBundle } from '@jupyterlab/translation';
import type { ReadonlyPartialJSONObject } from '@lumino/coreutils';
import { DisposableSet, IDisposable } from '@lumino/disposable';
import type { Widget } from '@lumino/widgets';
import type { HighlightActions } from './actions';
import { CommandIds } from './constants';
import type { TrackedDocuments } from './documents';
import type { IExporter } from './export';
import type { NotePopover } from './popover';
import type { ICaptureReader } from './captures';
import { Problem, problemMessage } from './messages';
import type { HighlightRegistry } from './registry';
import type { RenderedHosts } from './renderer';
import type { ICapture } from './selection';
import type { IDocumentAdapter } from './sources';

type CommandOptions = Parameters<JupyterFrontEnd['commands']['addCommand']>[1];

export interface ICommandDeps {
  readonly app: JupyterFrontEnd;
  readonly colors: Pick<HighlightRegistry, 'palette' | 'defaultColor'>;
  readonly captures: ICaptureReader;
  readonly actions: HighlightActions;
  readonly popover: NotePopover;
  readonly hosts: RenderedHosts;
  readonly exporter: IExporter;
  readonly documents: TrackedDocuments;
  readonly trans: TranslationBundle;
  readonly palette: ICommandPalette | null;
}

function unusableReason(capture: ICapture | null): Problem | null {
  if (capture === null || capture.segments.length === 0) {
    return capture?.failure ?? 'no-selection';
  }
  return capture.adapter.readOnly ? 'read-only' : null;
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
    return deps.trans.__('Highlight');
  }
  const entry = deps.colors.palette.find(e => e.name === args.color);
  return entry?.label ?? args.color;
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
    execute: async args => {
      const capture = captures.take();
      if (capture) {
        await actions.highlight(capture, colorOf(deps, args));
        return;
      }
      actions.notify('no-selection');
    }
  };
}

function clickedMark(
  deps: ICommandDeps,
  capture: ICapture
): HTMLElement | null {
  const [segment] = capture.segments;
  const host = segment?.source.host();
  const clicked =
    capture.segments.length === 1 &&
    segment.range === null &&
    segment.touched.length === 1;
  return clicked && host
    ? (deps.hosts.get(host)?.marks[segment.touched[0]] ?? null)
    : null;
}

function openNote(deps: ICommandDeps, capture: ICapture | null): void {
  if (!capture) {
    deps.actions.notify('no-selection');
    return;
  }
  const mark = clickedMark(deps, capture);
  if (mark) {
    deps.popover.openMark(capture.adapter, mark);
    return;
  }
  if (capture.failure) {
    deps.actions.notify(capture.failure);
    return;
  }
  deps.popover.openPending(capture);
}

function addNoteCommand(deps: ICommandDeps): CommandOptions {
  const { trans, captures } = deps;
  return {
    label: () =>
      touchesNote(captures.active())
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
    execute: async () => {
      const capture = captures.take();
      if (capture) {
        await deps.actions.remove(capture);
        return;
      }
      deps.actions.notify('no-highlight');
    }
  };
}

function exportCommand(
  deps: ICommandDeps,
  label: string,
  run: (adapter: IDocumentAdapter) => Promise<void>
): CommandOptions {
  return {
    label,
    isEnabled: () => deps.documents.current() !== null,
    execute: async () => {
      const adapter = deps.documents.current();
      if (adapter) {
        await run(adapter);
      }
    }
  };
}

function definitions(deps: ICommandDeps): [string, CommandOptions][] {
  const { trans, exporter } = deps;
  return [
    [CommandIds.highlight, highlightCommand(deps)],
    [CommandIds.addNote, addNoteCommand(deps)],
    [CommandIds.remove, removeCommand(deps)],
    [
      CommandIds.exportClipboard,
      exportCommand(deps, trans.__('Copy Highlights to Clipboard'), a =>
        exporter.copy(a)
      )
    ],
    [
      CommandIds.exportFile,
      exportCommand(deps, trans.__('Save Highlights as Markdown'), a =>
        exporter.save(a)
      )
    ]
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
