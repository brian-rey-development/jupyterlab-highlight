import { Notification } from '@jupyterlab/apputils';
import type { IRenderMimeRegistry } from '@jupyterlab/rendermime';
import type { TranslationBundle } from '@jupyterlab/translation';
import type { IAnalysis, IPlanOptions } from '../core';
import type { IHighlightChange } from '../tokens';
import { tryAnalysisFor } from './analysis';
import { EXTENSION_ID, NOTIFICATION_MS } from './constants';
import type { Problem } from './messages';
import { refusalOf } from './refusal';
import { renderVerdict } from './render-guard';
import type { ISettingsSource } from './settings';
import type { IDocumentAdapter } from './sources';
import { IPlanned, isCurrent, IStep, shifted } from './steps';

export const SAVE_TIMEOUT_MS = 15_000;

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
  emit(change: IHighlightChange): void;
  notify(problem: Problem): void;
}

type Outcome = 'applied' | 'unchanged' | 'failed';

export function failureProblem(error: unknown): Problem {
  return error instanceof RangeError ? 'too-large' : 'edit-failed';
}

export function reportFailure(
  error: unknown,
  notify: (problem: Problem) => void
): void {
  console.error(`${EXTENSION_ID}: the edit failed.`, error);
  notify(failureProblem(error));
}

function timeout(ms: number): [Promise<'timeout'>, () => void] {
  let id: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<'timeout'>(resolve => {
    id = setTimeout(() => resolve('timeout'), ms);
  });
  return [expired, () => clearTimeout(id)];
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
  private readonly _queues = new WeakMap<IDocumentAdapter, Promise<unknown>>();

  constructor(private readonly _deps: IPipelineDeps) {}

  /**
   * Resolves true when the edit is in the document, even if saving failed.
   * The save runs after the queue slot is released, so a stalled server
   * cannot hold up later edits.
   */
  async run(
    adapter: IDocumentAdapter,
    steps: readonly IStep[],
    options: IRunOptions = {}
  ): Promise<boolean> {
    const outcome = await this._enqueue(adapter, () =>
      this._edit(adapter, steps, options)
    );
    if (outcome === 'applied') {
      await this._save(adapter);
    }
    return outcome !== 'failed';
  }

  private _enqueue(
    adapter: IDocumentAdapter,
    task: () => Promise<Outcome>
  ): Promise<Outcome> {
    const previous = this._queues.get(adapter) ?? Promise.resolve();
    const next = previous.then(task);
    this._queues.set(
      adapter,
      next.catch(() => undefined)
    );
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
      reportFailure(error, problem => this._deps.notify(problem));
      return 'failed';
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
    if (typeof planned === 'string') {
      return this._fail(planned);
    }
    const problem = this._commit(adapter, planned);
    return problem ? this._fail(problem) : 'applied';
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
    if (!isCurrent(step.segment)) {
      return 'stale';
    }
    const result = step.plan(step.segment.analysis, this._options());
    if (!result.ok) {
      return result.reason;
    }
    const { analysis } = step.segment;
    const problem = await this._renderProblem(analysis, result.source);
    return problem ?? { segment: step.segment, result };
  }

  private async _renderProblem(
    before: IAnalysis,
    source: string
  ): Promise<Problem | null> {
    const after = tryAnalysisFor(source);
    if (!after) {
      return 'too-large';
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
    return planned.length > 0 ? planned : nothingToDo(skipped);
  }

  private _commit(
    adapter: IDocumentAdapter,
    planned: readonly IPlanned[]
  ): Problem | null {
    const sources = planned.map(p => p.segment.source);
    const refusal = refusalOf(adapter, sources);
    if (refusal || !planned.every(p => isCurrent(p.segment))) {
      return refusal ?? 'stale';
    }
    adapter.transact(() =>
      planned.forEach(({ segment, result }) =>
        segment.source.apply(shifted(result.edits, segment.offset))
      )
    );
    this._announce(adapter, planned);
    return null;
  }

  private _announce(
    adapter: IDocumentAdapter,
    planned: readonly IPlanned[]
  ): void {
    planned.forEach(({ segment }) => segment.source.refresh());
    planned
      .flatMap(p => p.result.changes)
      .forEach(change => this._deps.emit({ ...change, path: adapter.path }));
  }

  private async _save(adapter: IDocumentAdapter): Promise<void> {
    if (adapter.isNotebook || !this._deps.settings().saveAfterEdit) {
      return;
    }
    const [expired, cancel] = timeout(SAVE_TIMEOUT_MS);
    try {
      const outcome = await Promise.race([adapter.save(), expired]);
      if (outcome === 'timeout') {
        this._saveFailed(
          this._deps.trans.__('The server did not answer in time.')
        );
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this._saveFailed(reason);
    } finally {
      cancel();
    }
  }

  private _saveFailed(reason: string): void {
    const { trans } = this._deps;
    Notification.error(
      trans.__('The edit was applied but saving failed. %1', reason),
      { autoClose: NOTIFICATION_MS }
    );
  }
}
