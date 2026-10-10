import { Dialog, Notification, showDialog } from '@jupyterlab/apputils';
import { IRenderMimeRegistry, removeMath } from '@jupyterlab/rendermime';
import type { IRenderMime } from '@jupyterlab/rendermime-interfaces';
import type { TranslationBundle } from '@jupyterlab/translation';
import {
  analyze,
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
  renderSource
} from '../core';
import type { IHighlightChange } from '../tokens';
import { Problem, problemMessage } from './messages';
import type { ICapture, ISegment } from './selection';
import type { IHighlightSettings } from './settings';
import type { IDocumentAdapter } from './sources';

const NOTIFICATION_MS = 6000;
const MARK_TAGS = /<mark class="[^"]*">|<\/mark>/g;
const ID_ATTRIBUTES = / (?:id|data-jupyter-id)="[^"]*"/g;

export interface IActionDeps {
  readonly rendermime: IRenderMimeRegistry;
  readonly trans: TranslationBundle;
  settings(): IHighlightSettings;
  emit(change: IHighlightChange): void;
}

interface IStep {
  readonly segment: ISegment;
  readonly plan: (analysis: IAnalysis, options: IPlanOptions) => PlanResult;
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
  const { text } = removeMath(renderSource(analyze(markdown)));
  const html = await parser.render(text);
  return html.replace(MARK_TAGS, '').replace(ID_ATTRIBUTES, '');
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

export class HighlightActions {
  constructor(private readonly _deps: IActionDeps) {}

  notify(problem: Problem): void {
    const message = problemMessage(this._deps.trans, problem);
    Notification.warning(message, { autoClose: NOTIFICATION_MS });
  }

  private _options(): IPlanOptions {
    const { defaultColor, notePrefix } = this._deps.settings();
    return { defaultColor, notePrefix };
  }

  private async _plan(step: IStep): Promise<IPlanned | Problem> {
    if (step.segment.source.text() !== step.segment.text) {
      return 'stale';
    }
    const result = step.plan(step.segment.analysis, this._options());
    if (!result.ok) {
      return result.reason;
    }
    const parser = this._deps.rendermime.markdownParser;
    const same = await rendersSame(
      parser,
      step.segment.analysis,
      analyze(result.source)
    );
    return same ? { segment: step.segment, result } : 'parser-mismatch';
  }

  private async _planAll(
    steps: readonly IStep[]
  ): Promise<IPlanned[] | Problem> {
    const planned: IPlanned[] = [];
    for (const step of steps) {
      const outcome = await this._plan(step);
      if (typeof outcome === 'string') {
        return outcome;
      }
      planned.push(outcome);
    }
    return planned;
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

  /** Plan every step, check them all, then apply all of them or none. */
  async run(
    adapter: IDocumentAdapter,
    steps: readonly IStep[]
  ): Promise<boolean> {
    const planned = await this._planAll(steps);
    const stale =
      typeof planned !== 'string' &&
      planned.some(p => p.segment.source.text() !== p.segment.text);
    if (typeof planned === 'string' || stale) {
      this.notify(typeof planned === 'string' ? planned : 'stale');
      return false;
    }
    this._commit(adapter, planned);
    if (!adapter.isNotebook && this._deps.settings().saveAfterEdit) {
      await adapter.save();
    }
    return true;
  }

  async highlight(capture: ICapture, color: string): Promise<boolean> {
    const steps = capture.segments.map(segment => ({
      segment,
      plan: (a: IAnalysis, o: IPlanOptions) =>
        segment.range
          ? planHighlight(a, segment.range, color, o)
          : planRecolor(a, segment.touched[0], color, o)
    }));
    return this._runCapture(capture, steps);
  }

  async remove(capture: ICapture): Promise<boolean> {
    const touched = capture.segments.flatMap(s =>
      s.touched.map(i => s.analysis.highlights[i])
    );
    if (touched.length === 0) {
      return this._fail(capture.failure ?? 'no-highlight');
    }
    if (touched.some(h => h?.note) && !(await this._confirmNoteLoss())) {
      return false;
    }
    const steps = capture.segments.map(segment => ({
      segment,
      plan: (a: IAnalysis) =>
        segment.range
          ? planRemove(a, segment.range)
          : planRemoveAt(a, segment.touched[0])
    }));
    return this.run(capture.adapter, steps);
  }

  recolor(
    adapter: IDocumentAdapter,
    segment: ISegment,
    index: number,
    color: string
  ): Promise<boolean> {
    return this.run(adapter, [
      { segment, plan: (a, o) => planRecolor(a, index, color, o) }
    ]);
  }

  setNote(
    adapter: IDocumentAdapter,
    segment: ISegment,
    index: number,
    note: string
  ): Promise<boolean> {
    return this.run(adapter, [
      { segment, plan: (a, o) => planSetNote(a, index, note, o) }
    ]);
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
    return this.run(adapter, [{ segment, plan: a => planRemoveAt(a, index) }]);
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
    return this.run(adapter, [{ segment, plan }]);
  }

  deleteDefinition(
    adapter: IDocumentAdapter,
    segment: ISegment,
    identifier: string
  ): Promise<boolean> {
    return this.run(adapter, [
      { segment, plan: a => planDeleteDefinition(a, identifier) }
    ]);
  }

  private _runCapture(
    capture: ICapture,
    steps: readonly IStep[]
  ): Promise<boolean> {
    if (steps.length === 0) {
      return this._fail(capture.failure ?? 'no-selection');
    }
    return this.run(capture.adapter, steps);
  }

  private async _fail(problem: Problem): Promise<boolean> {
    this.notify(problem);
    return false;
  }

  private async _confirmNoteLoss(): Promise<boolean> {
    if (!this._deps.settings().confirmRemoveWithNote) {
      return true;
    }
    const trans = this._deps.trans;
    const result = await showDialog({
      title: trans.__('Remove highlight and note?'),
      body: trans.__(
        'The note attached to this highlight will be deleted too. You can undo this in the editor.'
      ),
      buttons: [
        Dialog.cancelButton(),
        Dialog.warnButton({ label: trans.__('Remove') })
      ]
    });
    return result.button.accept;
  }
}
