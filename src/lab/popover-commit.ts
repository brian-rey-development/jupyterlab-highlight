import type { TranslationBundle } from '@jupyterlab/translation';
import type { HighlightActions } from './actions';
import type { RenderedHosts } from './hosts';
import { IOpenPopover, runBusy } from './popover-flow';
import { liveMark, liveSession, saveSession, Session } from './popover-session';

export interface ICommitDeps {
  readonly actions: HighlightActions;
  readonly hosts: RenderedHosts;
  readonly trans: TranslationBundle;
}

async function attempt(
  deps: ICommitDeps,
  open: IOpenPopover,
  task: () => Promise<boolean>,
  stillOpen: () => boolean
): Promise<boolean> {
  try {
    return (await runBusy(open.view, task)) && stillOpen();
  } catch (error) {
    deps.actions.notifyFailure(error);
    return false;
  }
}

export async function commitSave(
  deps: ICommitDeps,
  open: IOpenPopover,
  stillOpen: () => boolean
): Promise<Session | null> {
  const live = liveSession(deps.hosts, open.session);
  if (!live) {
    open.view.showChanged();
    return null;
  }
  const task = (): Promise<boolean> =>
    saveSession(deps.actions, live, open.view);
  return (await attempt(deps, open, task, stillOpen)) ? live : null;
}

export async function commitRemove(
  deps: ICommitDeps,
  open: IOpenPopover,
  stillOpen: () => boolean
): Promise<Session | null> {
  const { session } = open;
  const live = session.kind === 'mark' ? liveMark(deps.hosts, session) : null;
  if (!live) {
    open.view.showChanged();
    return null;
  }
  const { adapter, segment, index } = live;
  const task = (): Promise<boolean> =>
    deps.actions.removeAt(adapter, segment, index);
  return (await attempt(deps, open, task, stillOpen)) ? live : null;
}
