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
import type { AnalysisCache } from './analysis';
import { confirm, deleteNoteText, IConfirmText, noteLossText } from './confirm';
import { NOTIFICATION_MS } from './constants';
import { Problem, problemMessage } from './messages';
import { EditPipeline, reportFailure } from './pipeline';
import type { ICapture } from './selection';
import type { ISegment } from './segments';
import type { ISettingsSource } from './settings';
import type { IDocumentAdapter } from './sources';
import { hasNoteLink, highlightStep, IStep, removeStep } from './steps';

export interface IActionDeps extends ISettingsSource {
  readonly rendermime: Pick<IRenderMimeRegistry, 'markdownParser'>;
  readonly trans: TranslationBundle;
  readonly analyses?: AnalysisCache;
  emit(change: IHighlightChange): void;
}

function singleStep(segment: ISegment, plan: IStep['plan']): readonly [IStep] {
  return [{ segment, plan }];
}

export class HighlightActions {
  private readonly _pipeline: EditPipeline;

  constructor(private readonly _deps: IActionDeps) {
    const { rendermime, trans, analyses } = _deps;
    this._pipeline = new EditPipeline({
      rendermime,
      trans,
      analyses,
      settings: () => _deps.settings(),
      emit: change => _deps.emit(change),
      notify: problem => this.notify(problem)
    });
  }

  notify(problem: Problem): void {
    const message = problemMessage(this._deps.trans, problem);
    Notification.warning(message, { autoClose: NOTIFICATION_MS });
  }

  /** For callers that catch a rejected action: logs it and tells the user. */
  notifyFailure(error: unknown): void {
    reportFailure(error, problem => this.notify(problem));
  }

  /**
   * Highlight the capture. Across several cells, cells with nothing to
   * change are skipped as long as one cell takes the highlight.
   */
  async highlight(capture: ICapture, color: string): Promise<boolean> {
    const steps = capture.segments.map(s => highlightStep(s, color));
    if (steps.length === 0) {
      return this._failWith(capture.failure ?? 'no-selection');
    }
    return this._pipeline.run(capture.adapter, steps, { skipUnusable: true });
  }

  async remove(capture: ICapture): Promise<boolean> {
    const hit = capture.segments.filter(s => s.touched.length > 0);
    if (hit.length === 0) {
      return this._failWith(capture.failure ?? 'no-highlight');
    }
    const lossy = hit.some(s =>
      s.touched.some(i => hasNoteLink(s.analysis, i))
    );
    if (lossy && !(await this._confirmLoss(capture.adapter))) {
      return false;
    }
    return this._pipeline.run(capture.adapter, hit.map(removeStep));
  }

  recolor(
    adapter: IDocumentAdapter,
    segment: ISegment,
    index: number,
    color: string
  ): Promise<boolean> {
    const plan = (a: IAnalysis, o: IPlanOptions) =>
      planRecolor(a, index, color, o);
    return this._pipeline.run(adapter, singleStep(segment, plan), {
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
    return this._pipeline.run(adapter, singleStep(segment, plan), {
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
    return this._pipeline.run(adapter, singleStep(segment, plan), {
      quietUnchanged: true
    });
  }

  async removeAt(
    adapter: IDocumentAdapter,
    segment: ISegment,
    index: number
  ): Promise<boolean> {
    const lossy = hasNoteLink(segment.analysis, index);
    if (lossy && !(await this._confirmLoss(adapter))) {
      return false;
    }
    const plan = (a: IAnalysis) => planRemoveAt(a, index);
    return this._pipeline.run(adapter, singleStep(segment, plan));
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
    return this._pipeline.run(adapter, singleStep(segment, plan), {
      quietUnchanged: plain
    });
  }

  deleteDefinition(
    adapter: IDocumentAdapter,
    segment: ISegment,
    identifier: string
  ): Promise<boolean> {
    const plan = (a: IAnalysis) => planDeleteDefinition(a, identifier);
    const step: IStep = { segment, plan, removesText: true };
    return this._pipeline.run(adapter, [step]);
  }

  confirmDeleteNote(adapter?: IDocumentAdapter): Promise<boolean> {
    const text = deleteNoteText(this._deps.trans, adapter?.isNotebook ?? false);
    return this._confirm(text);
  }

  private _confirmLoss(adapter: IDocumentAdapter): Promise<boolean> {
    return this._confirm(noteLossText(this._deps.trans, adapter.isNotebook));
  }

  private _confirm(text: IConfirmText): Promise<boolean> {
    return this._deps.settings().confirmRemoveWithNote
      ? confirm(text)
      : Promise.resolve(true);
  }

  private _failWith(problem: Problem): false {
    this.notify(problem);
    return false;
  }
}
