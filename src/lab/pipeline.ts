import type { IRenderMimeRegistry } from '@jupyterlab/rendermime';
import type { TranslationBundle } from '@jupyterlab/translation';
import type { IAnalysis, IPlanOptions } from '../core';
import type { IHighlightChange } from '../tokens';
import { AnalysisCache } from './analysis';
import { publicChange } from './change-event';
import { commitPlanned } from './commit';
import { EXTENSION_ID } from './constants';
import { errorText, Problem } from './messages';
import { refusalOf } from './refusal';
import { renderVerdict } from './render-guard';
import { saveInBackground } from './saving';
import type { ISettingsSource } from './settings';
import type { IDocumentAdapter } from './sources';
import { IPlanned, isCurrent, IStep } from './steps';

const SKIPPABLE: readonly Problem[] = [
  'outside-text',
  'in-code',
  'in-html',
  'in-math',
  'empty-selection',
  'unchanged'
];

export interface IRunOptions {
  /** Drop segments that have nothing to change if others succeed. */
  readonly skipUnusable?: boolean;
  /** Treat a plan that changes nothing as done instead of a problem. */
  readonly quietUnchanged?: boolean;
}

export interface IPipelineDeps extends ISettingsSource {
  readonly rendermime: Pick<IRenderMimeRegistry, 'markdownParser'>;
  readonly trans: TranslationBundle;
  /** Shared with the renderer so a verified plan is not analyzed twice. */
  readonly analyses?: AnalysisCache;
  emit(change: IHighlightChange): void;
  notify(problem: Problem): void;
}

type Outcome = 'applied' | 'unchanged' | 'failed';

function failureProblem(error: unknown): Problem {
  return error instanceof RangeError ? 'too-large' : 'edit-failed';
}

export function reportFailure(
  error: unknown,
  notify: (problem: Problem) => void
): void {
  console.error(`${EXTENSION_ID}: the edit failed: ${errorText(error)}`, error);
  notify(failureProblem(error));
}

function nothingToDo(skipped: readonly Problem[]): Problem {
  return skipped.includes('unchanged')
    ? 'unchanged'
    : (skipped[skipped.length - 1] ?? 'no-selection');
}

/**
 * Plans, verifies and applies edits. Runs are queued per document, so an
 * action planned on a snapshot that an earlier action just changed is
 * refused as stale instead of applied on top of it.
 */
export class EditPipeline {
  private readonly _queues = new WeakMap<IDocumentAdapter, Promise<Outcome>>();
  private readonly _analyses: AnalysisCache;

  constructor(private readonly _deps: IPipelineDeps) {
    this._analyses = _deps.analyses ?? new AnalysisCache();
  }

  /**
   * Resolves true as soon as the edit is in the document. Saving runs
   * afterwards on its own and reports its own outcome, so a stalled server
   * neither keeps the editor busy nor holds up later edits.
   */
  async run(
    adapter: IDocumentAdapter,
    steps: readonly IStep[],
    options: IRunOptions = {}
  ): Promise<boolean> {
    const outcome = await this._enqueue(adapter, () =>
      this._edit(adapter, steps, options)
    );
    if (outcome === 'applied' && this._shouldSave(adapter)) {
      saveInBackground(adapter, this._deps.trans);
    }
    return outcome !== 'failed';
  }

  private _shouldSave(adapter: IDocumentAdapter): boolean {
    return !adapter.isNotebook && this._deps.settings().saveAfterEdit;
  }

  private _enqueue(
    adapter: IDocumentAdapter,
    task: () => Promise<Outcome>
  ): Promise<Outcome> {
    const previous =
      this._queues.get(adapter) ?? Promise.resolve<Outcome>('unchanged');
    const next = previous.then(task);
    this._queues.set(adapter, next);
    return next;
  }

  private async _edit(
    adapter: IDocumentAdapter,
    steps: readonly IStep[],
    options: IRunOptions
  ): Promise<Outcome> {
    try {
      return await this._attempt(adapter, steps, options);
    } catch (error) {
      this._contain(error);
      return 'failed';
    }
  }

  private _contain(error: unknown): void {
    try {
      reportFailure(error, problem => this._deps.notify(problem));
    } catch (reporting) {
      console.error(`${EXTENSION_ID}: reporting a failure failed.`, reporting);
    }
  }

  private async _attempt(
    adapter: IDocumentAdapter,
    steps: readonly IStep[],
    options: IRunOptions
  ): Promise<Outcome> {
    const sources = steps.map(s => s.segment.source);
    const refusal = refusalOf(adapter, sources);
    const planned = refusal ?? (await this._planAll(steps, options));
    if (planned === 'unchanged' && options.quietUnchanged) {
      return 'unchanged';
    }
    return typeof planned === 'string'
      ? this._fail(planned)
      : this._apply(adapter, planned);
  }

  private _apply(
    adapter: IDocumentAdapter,
    planned: readonly IPlanned[]
  ): Outcome {
    const problem = commitPlanned(adapter, planned);
    if (problem) {
      return this._fail(problem);
    }
    this._announce(adapter, planned);
    return 'applied';
  }

  private _fail(problem: Problem): 'failed' {
    this._deps.notify(problem);
    return 'failed';
  }

  private _options(): IPlanOptions {
    const { defaultColor, notePrefix } = this._deps.settings();
    return { defaultColor, notePrefix };
  }

  private async _plan(step: IStep): Promise<IPlanned | Problem> {
    const { segment } = step;
    if (!isCurrent(segment)) {
      return 'stale';
    }
    const result = step.plan(segment.analysis, this._options());
    if (!result.ok) {
      return result.reason;
    }
    const after = this._analyses.get(result.source);
    if (!after) {
      return 'too-large';
    }
    const problem = step.removesText
      ? null
      : await this._renderProblem(segment.analysis, after);
    return problem ?? { segment, result, after };
  }

  private async _renderProblem(
    before: IAnalysis,
    after: IAnalysis
  ): Promise<Problem | null> {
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
    return planned.length > 0 ? planned : nothingToDo(skipped);
  }

  private _announce(
    adapter: IDocumentAdapter,
    planned: readonly IPlanned[]
  ): void {
    const { defaultColor } = this._deps.settings();
    try {
      planned.forEach(({ segment }) => segment.source.refresh());
    } catch (error) {
      console.error(`${EXTENSION_ID}: refreshing a view failed.`, error);
    }
    planned
      .flatMap(({ result, after }) =>
        result.changes.map(change =>
          publicChange(change, adapter.path, defaultColor, after)
        )
      )
      .forEach(change => this._emit(change));
  }

  private _emit(change: IHighlightChange): void {
    try {
      this._deps.emit(change);
    } catch (error) {
      console.error(`${EXTENSION_ID}: a change listener failed.`, error);
    }
  }
}
