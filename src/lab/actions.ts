import { Notification } from '@jupyterlab/apputils';
import type { IRenderMimeRegistry } from '@jupyterlab/rendermime';
import type { TranslationBundle } from '@jupyterlab/translation';
import {
  IAnalysis,
  IPlanOptions,
  IRange,
  planDeleteDefinition,
  planHighlightWithNote,
  planRecolor,
  planRecolorWithNote,
  planRemoveAt,
  planSetNote
} from '../core';
import type { IHighlightChange } from '../tokens';
import { tryAnalysisFor } from './analysis';
import { confirm, deleteNoteText, IConfirmText, noteLossText } from './confirm';
import { EXTENSION_ID, NOTIFICATION_MS } from './constants';
import { Problem, problemMessage } from './messages';
import { renderVerdict } from './render-guard';
import type { ICapture, ISegment } from './selection';
import type { ISettingsSource } from './settings';
import type { IDocumentAdapter } from './sources';
import {
  hasNote,
  highlightStep,
  IPlanned,
  isCurrent,
  IStep,
  removeStep,
  shifted
} from './steps';

const SKIPPABLE: readonly Problem[] = [
  'outside-text',
  'in-code',
  'in-html',
  'in-math',
  'empty-selection',
  'unchanged'
];

export interface IActionDeps extends ISettingsSource {
  readonly rendermime: Pick<IRenderMimeRegistry, 'markdownParser'>;
  readonly trans: TranslationBundle;
  emit(change: IHighlightChange): void;
}

interface IRunOptions {
  /** Drop segments that have nothing to change if others succeed. */
  readonly skipUnusable?: boolean;
  /** Treat a plan that changes nothing as done instead of a problem. */
  readonly quietUnchanged?: boolean;
}

function singleStep(segment: ISegment, plan: IStep['plan']): readonly [IStep] {
  return [{ segment, plan }];
}

export class HighlightActions {
  private readonly _queues = new WeakMap<IDocumentAdapter, Promise<unknown>>();

  constructor(private readonly _deps: IActionDeps) {}

  notify(problem: Problem): void {
    const message = problemMessage(this._deps.trans, problem);
    Notification.warning(message, { autoClose: NOTIFICATION_MS });
  }

  /**
   * Highlight the capture. Across several cells, cells with nothing to
   * change are skipped as long as one cell takes the highlight.
   */
  async highlight(capture: ICapture, color: string): Promise<boolean> {
    const steps = capture.segments.map(s => highlightStep(s, color));
    if (steps.length === 0) {
      return this._fail(capture.failure ?? 'no-selection');
    }
    return this._run(capture.adapter, steps, { skipUnusable: true });
  }

  async remove(capture: ICapture): Promise<boolean> {
    const hit = capture.segments.filter(s => s.touched.length > 0);
    if (hit.length === 0) {
      return this._fail(capture.failure ?? 'no-highlight');
    }
    const lossy = hit.some(s => hasNote(s, s.touched));
    if (lossy && !(await this._confirm(noteLossText(this._deps.trans)))) {
      return false;
    }
    return this._run(capture.adapter, hit.map(removeStep));
  }

  recolor(
    adapter: IDocumentAdapter,
    segment: ISegment,
    index: number,
    color: string
  ): Promise<boolean> {
    const plan = (a: IAnalysis, o: IPlanOptions) =>
      planRecolor(a, index, color, o);
    return this._run(adapter, singleStep(segment, plan), {
      quietUnchanged: true
    });
  }

  recolorWithNote(
    adapter: IDocumentAdapter,
    segment: ISegment,
    index: number,
    color: string,
    note: string
  ): Promise<boolean> {
    const plan = (a: IAnalysis, o: IPlanOptions) =>
      planRecolorWithNote(a, index, color, note, o);
    return this._run(adapter, singleStep(segment, plan), {
      quietUnchanged: true
    });
  }

  setNote(
    adapter: IDocumentAdapter,
    segment: ISegment,
    index: number,
    note: string
  ): Promise<boolean> {
    const plan = (a: IAnalysis, o: IPlanOptions) =>
      planSetNote(a, index, note, o);
    return this._run(adapter, singleStep(segment, plan), {
      quietUnchanged: true
    });
  }

  async removeAt(
    adapter: IDocumentAdapter,
    segment: ISegment,
    index: number
  ): Promise<boolean> {
    const lossy = hasNote(segment, [index]);
    if (lossy && !(await this._confirm(noteLossText(this._deps.trans)))) {
      return false;
    }
    const plan = (a: IAnalysis) => planRemoveAt(a, index);
    return this._run(adapter, singleStep(segment, plan));
  }

  highlightWithNote(
    adapter: IDocumentAdapter,
    segment: ISegment,
    range: IRange,
    color: string,
    note: string
  ): Promise<boolean> {
    const plan = (a: IAnalysis, o: IPlanOptions) =>
      planHighlightWithNote(a, range, color, note, o);
    const plain = note.trim() === '';
    return this._run(adapter, singleStep(segment, plan), {
      quietUnchanged: plain
    });
  }

  deleteDefinition(
    adapter: IDocumentAdapter,
    segment: ISegment,
    identifier: string
  ): Promise<boolean> {
    const plan = (a: IAnalysis) => planDeleteDefinition(a, identifier);
    return this._run(adapter, singleStep(segment, plan));
  }

  confirmDeleteNote(): Promise<boolean> {
    return this._confirm(deleteNoteText(this._deps.trans));
  }

  private _confirm(text: IConfirmText): Promise<boolean> {
    return this._deps.settings().confirmRemoveWithNote
      ? confirm(text)
      : Promise.resolve(true);
  }

  private _options(): IPlanOptions {
    const { defaultColor, notePrefix } = this._deps.settings();
    return { defaultColor, notePrefix };
  }

  private async _plan(step: IStep): Promise<IPlanned | Problem> {
    if (!isCurrent(step.segment)) {
      return 'stale';
    }
    const result = step.plan(step.segment.analysis, this._options());
    if (!result.ok) {
      return result.reason;
    }
    const problem = await this._renderProblem(
      step.segment.analysis,
      result.source
    );
    return problem ?? { segment: step.segment, result };
  }

  private async _renderProblem(
    before: IAnalysis,
    source: string
  ): Promise<Problem | null> {
    const after = tryAnalysisFor(source);
    if (!after) {
      return 'parser-mismatch';
    }
    try {
      const { markdownParser } = this._deps.rendermime;
      const verdict = await renderVerdict(markdownParser, before, after);
      return verdict === 'different' ? 'parser-mismatch' : null;
    } catch (error) {
      console.error(`${EXTENSION_ID}: the markdown parser failed.`, error);
      return 'parser-error';
    }
  }

  private async _planAll(
    steps: readonly IStep[],
    options: IRunOptions
  ): Promise<IPlanned[] | Problem> {
    const planned: IPlanned[] = [];
    const skipped: Problem[] = [];
    for (const step of steps) {
      const outcome = await this._plan(step);
      if (typeof outcome !== 'string') {
        planned.push(outcome);
      } else if (options.skipUnusable && SKIPPABLE.includes(outcome)) {
        skipped.push(outcome);
      } else {
        return outcome;
      }
    }
    return planned.length > 0 ? planned : this._nothingToDo(skipped);
  }

  private _nothingToDo(skipped: readonly Problem[]): Problem {
    return skipped.includes('unchanged')
      ? 'unchanged'
      : (skipped[skipped.length - 1] ?? 'no-selection');
  }

  private _commit(
    adapter: IDocumentAdapter,
    planned: readonly IPlanned[]
  ): boolean {
    const current = planned.every(p => isCurrent(p.segment));
    if (!current || adapter.isDisposed) {
      return false;
    }
    adapter.transact(() =>
      planned.forEach(({ segment, result }) =>
        segment.source.apply(shifted(result.edits, segment.offset))
      )
    );
    planned.forEach(({ segment }) => segment.source.refresh());
    planned
      .flatMap(p => p.result.changes)
      .forEach(change => this._deps.emit({ ...change, path: adapter.path }));
    return true;
  }

  private async _save(adapter: IDocumentAdapter): Promise<void> {
    if (adapter.isNotebook || !this._deps.settings().saveAfterEdit) {
      return;
    }
    try {
      await adapter.save();
    } catch (error) {
      const { trans } = this._deps;
      const reason = error instanceof Error ? error.message : String(error);
      Notification.error(
        trans.__('The edit was applied but saving failed. %1', reason),
        { autoClose: NOTIFICATION_MS }
      );
    }
  }

  private _refusal(
    adapter: IDocumentAdapter,
    steps: readonly IStep[]
  ): Problem | null {
    if (adapter.isDisposed) {
      return 'stale';
    }
    if (adapter.readOnly) {
      return 'read-only';
    }
    return steps.some(s => !s.segment.source.isEditable()) ? 'locked' : null;
  }

  private async _prepare(
    adapter: IDocumentAdapter,
    steps: readonly IStep[],
    options: IRunOptions
  ): Promise<IPlanned[] | Problem> {
    return this._refusal(adapter, steps) ?? this._planAll(steps, options);
  }

  /**
   * Runs are queued per document, so an action planned on a snapshot that
   * an earlier action just changed is refused as stale instead of applied
   * on top of it.
   */
  private _run(
    adapter: IDocumentAdapter,
    steps: readonly IStep[],
    options: IRunOptions = {}
  ): Promise<boolean> {
    const previous = this._queues.get(adapter) ?? Promise.resolve();
    const next = previous.then(() => this._runNow(adapter, steps, options));
    this._queues.set(
      adapter,
      next.catch(() => undefined)
    );
    return next;
  }

  /**
   * Plan every step and check them all, then apply all of them or none.
   * Returns true when the edit is in the document, even if saving failed.
   */
  private async _runNow(
    adapter: IDocumentAdapter,
    steps: readonly IStep[],
    options: IRunOptions
  ): Promise<boolean> {
    const planned = await this._prepare(adapter, steps, options);
    if (planned === 'unchanged' && options.quietUnchanged) {
      return true;
    }
    if (typeof planned === 'string') {
      return this._fail(planned);
    }
    if (!this._commit(adapter, planned)) {
      return this._fail('stale');
    }
    await this._save(adapter);
    return true;
  }

  private _fail(problem: Problem): false {
    this.notify(problem);
    return false;
  }
}
