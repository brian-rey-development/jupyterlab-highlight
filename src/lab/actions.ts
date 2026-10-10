import { Dialog, Notification, showDialog } from '@jupyterlab/apputils';
import { IRenderMimeRegistry, removeMath } from '@jupyterlab/rendermime';
import type { IRenderMime } from '@jupyterlab/rendermime-interfaces';
import type { TranslationBundle } from '@jupyterlab/translation';
import {
  changedBlocks,
  IAnalysis,
  IEdit,
  IPlanOptions,
  IRange,
  planDeleteDefinition,
  planHighlight,
  planHighlightWithNote,
  planRecolor,
  planRemove,
  planRemoveAt,
  planSetNote,
  PlanResult,
  renderSource,
  stripHighlightTags,
  tryAnalyze
} from '../core';
import type { IHighlightChange } from '../tokens';
import { Problem, problemMessage } from './messages';
import type { ICapture, ISegment } from './selection';
import type { IHighlightSettings } from './settings';
import type { IDocumentAdapter } from './sources';

const NOTIFICATION_MS = 6000;
const ID_ATTRIBUTES = / (?:id|data-jupyter-id)="[^"]*"/g;
const SKIPPABLE: readonly Problem[] = [
  'outside-text',
  'in-code',
  'in-html',
  'empty-selection'
];

export interface IActionDeps {
  readonly rendermime: Pick<IRenderMimeRegistry, 'markdownParser'>;
  readonly trans: TranslationBundle;
  settings(): IHighlightSettings;
  emit(change: IHighlightChange): void;
}

interface IStep {
  readonly segment: ISegment;
  readonly plan: (analysis: IAnalysis, options: IPlanOptions) => PlanResult;
}

interface IRunOptions {
  /** Drop segments that have nothing to highlight if others succeed. */
  readonly skipUnusable?: boolean;
  /** Treat a plan that changes nothing as done instead of a problem. */
  readonly quietUnchanged?: boolean;
}

interface IPlanned {
  readonly segment: ISegment;
  readonly result: Extract<PlanResult, { ok: true }>;
}

function shifted(edits: readonly IEdit[], offset: number): IEdit[] {
  return edits.map(e => ({
    start: e.start + offset,
    end: e.end + offset,
    text: e.text
  }));
}

async function blockHtml(
  parser: IRenderMime.IMarkdownParser,
  markdown: string
): Promise<string> {
  const analysis = tryAnalyze(markdown);
  const { text } = removeMath(analysis ? renderSource(analysis) : markdown);
  const html = await parser.render(text);
  return stripHighlightTags(html).replace(ID_ATTRIBUTES, '');
}

/**
 * Render every changed top level block with JupyterLab's own markdown
 * parser, before and after, and compare with highlight tags removed. The
 * core already proves equivalence for CommonMark; this covers the few
 * places where marked deviates from it.
 */
async function rendersSame(
  parser: IRenderMime.IMarkdownParser | null,
  before: IAnalysis,
  after: IAnalysis
): Promise<boolean> {
  const pairs = changedBlocks(before, after);
  if (!parser || pairs === null) {
    return pairs !== null;
  }
  for (const [a, b] of pairs) {
    const [x, y] = await Promise.all([
      blockHtml(parser, a),
      blockHtml(parser, b)
    ]);
    if (x !== y) {
      return false;
    }
  }
  return true;
}

function isCurrent(segment: ISegment): boolean {
  return segment.source.isAlive() && segment.source.text() === segment.text;
}

function removeStep(segment: ISegment): IStep {
  return {
    segment,
    plan: a =>
      segment.range
        ? planRemove(a, segment.range)
        : planRemoveAt(a, segment.touched[0])
  };
}

function highlightStep(segment: ISegment, color: string): IStep {
  return {
    segment,
    plan: (a, o) =>
      segment.range
        ? planHighlight(a, segment.range, color, o)
        : planRecolor(a, segment.touched[0], color, o)
  };
}

export class HighlightActions {
  constructor(private readonly _deps: IActionDeps) {}

  notify(problem: Problem): void {
    const message = problemMessage(this._deps.trans, problem);
    Notification.warning(message, { autoClose: NOTIFICATION_MS });
  }

  /**
   * Highlight the capture. Across several cells, cells without anything
   * to highlight are skipped as long as one cell takes the highlight.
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
    const hasNote = hit.some(s =>
      s.touched.some(i => s.analysis.highlights[i]?.note)
    );
    if (hasNote && !(await this._confirmNoteLoss())) {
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
    const step = {
      segment,
      plan: (a: IAnalysis, o: IPlanOptions) => planRecolor(a, index, color, o)
    };
    return this._run(adapter, [step], { quietUnchanged: true });
  }

  setNote(
    adapter: IDocumentAdapter,
    segment: ISegment,
    index: number,
    note: string
  ): Promise<boolean> {
    const step = {
      segment,
      plan: (a: IAnalysis, o: IPlanOptions) => planSetNote(a, index, note, o)
    };
    return this._run(adapter, [step], { quietUnchanged: true });
  }

  async removeAt(
    adapter: IDocumentAdapter,
    segment: ISegment,
    index: number
  ): Promise<boolean> {
    if (
      segment.analysis.highlights[index]?.note &&
      !(await this._confirmNoteLoss())
    ) {
      return false;
    }
    const step = { segment, plan: (a: IAnalysis) => planRemoveAt(a, index) };
    return this._run(adapter, [step]);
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
    return this._run(adapter, [{ segment, plan }]);
  }

  deleteDefinition(
    adapter: IDocumentAdapter,
    segment: ISegment,
    identifier: string
  ): Promise<boolean> {
    const step = {
      segment,
      plan: (a: IAnalysis) => planDeleteDefinition(a, identifier)
    };
    return this._run(adapter, [step]);
  }

  /** Ask before an orphan note is deleted, honoring the same setting. */
  confirmDeleteNote(): Promise<boolean> {
    const { trans } = this._deps;
    return this._confirm({
      title: trans.__('Delete note?'),
      body: trans.__(
        'The note will be deleted. You can undo this in the editor.'
      ),
      accept: trans.__('Delete')
    });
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
    const same = await this._sameRender(step.segment.analysis, result.source);
    return same ? { segment: step.segment, result } : 'parser-mismatch';
  }

  private async _sameRender(
    before: IAnalysis,
    source: string
  ): Promise<boolean> {
    const after = tryAnalyze(source);
    if (!after) {
      return false;
    }
    try {
      return await rendersSame(
        this._deps.rendermime.markdownParser,
        before,
        after
      );
    } catch {
      return false;
    }
  }

  private async _planAll(
    steps: readonly IStep[],
    options: IRunOptions
  ): Promise<IPlanned[] | Problem> {
    const planned: IPlanned[] = [];
    let skipped: Problem | null = null;
    for (const step of steps) {
      const outcome = await this._plan(step);
      if (typeof outcome !== 'string') {
        planned.push(outcome);
      } else if (options.skipUnusable && SKIPPABLE.includes(outcome)) {
        skipped = outcome;
      } else {
        return outcome;
      }
    }
    return planned.length > 0 ? planned : (skipped ?? 'no-selection');
  }

  private _commit(
    adapter: IDocumentAdapter,
    planned: readonly IPlanned[]
  ): void {
    adapter.transact(() =>
      planned.forEach(({ segment, result }) =>
        segment.source.apply(shifted(result.edits, segment.offset))
      )
    );
    planned.forEach(({ segment }) => segment.source.refresh());
    planned
      .flatMap(p => p.result.changes)
      .forEach(change => this._deps.emit({ ...change, path: adapter.path }));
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

  private _refusal(adapter: IDocumentAdapter): Problem | null {
    if (adapter.isDisposed) {
      return 'stale';
    }
    return adapter.readOnly ? 'read-only' : null;
  }

  private async _prepare(
    adapter: IDocumentAdapter,
    steps: readonly IStep[],
    options: IRunOptions
  ): Promise<IPlanned[] | Problem> {
    const refusal = this._refusal(adapter);
    if (refusal) {
      return refusal;
    }
    const planned = await this._planAll(steps, options);
    const current =
      typeof planned === 'string' || planned.every(p => isCurrent(p.segment));
    return current && !adapter.isDisposed ? planned : 'stale';
  }

  /**
   * Plan every step and check them all, then apply all of them or none.
   * Returns true when the edit is in the document, even if saving failed.
   */
  private async _run(
    adapter: IDocumentAdapter,
    steps: readonly IStep[],
    options: IRunOptions = {}
  ): Promise<boolean> {
    const planned = await this._prepare(adapter, steps, options);
    if (planned === 'unchanged' && options.quietUnchanged) {
      return true;
    }
    if (typeof planned === 'string') {
      return this._fail(planned);
    }
    this._commit(adapter, planned);
    await this._save(adapter);
    return true;
  }

  private _fail(problem: Problem): false {
    this.notify(problem);
    return false;
  }

  private _confirmNoteLoss(): Promise<boolean> {
    const { trans } = this._deps;
    return this._confirm({
      title: trans.__('Remove highlight and note?'),
      body: trans.__(
        'The note attached to this highlight will be deleted too. You can undo this in the editor.'
      ),
      accept: trans.__('Remove')
    });
  }

  private async _confirm(text: {
    title: string;
    body: string;
    accept: string;
  }): Promise<boolean> {
    if (!this._deps.settings().confirmRemoveWithNote) {
      return true;
    }
    const result = await showDialog({
      title: text.title,
      body: text.body,
      buttons: [
        Dialog.cancelButton(),
        Dialog.warnButton({ label: text.accept })
      ]
    });
    return result.button.accept;
  }
}
