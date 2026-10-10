import { removeMath } from '@jupyterlab/rendermime';
import type { IRenderMime } from '@jupyterlab/rendermime-interfaces';
import {
  changedBlocks,
  IAnalysis,
  renderSource,
  stripHighlightTags
} from '../core';
import { tryAnalysisFor } from './analysis';

const ID_ATTRIBUTES = / (?:id|data-jupyter-id)="[^"]*"/g;

/**
 * `unchecked` means the application has no markdown parser, so the check
 * cannot run. The core already proves equivalence for CommonMark, which is
 * why an edit is still allowed then.
 */
export type RenderVerdict = 'same' | 'different' | 'unchecked';

async function blockHtml(
  parser: IRenderMime.IMarkdownParser,
  markdown: string
): Promise<string> {
  const analysis = tryAnalysisFor(markdown);
  const { text } = removeMath(analysis ? renderSource(analysis) : markdown);
  const html = await parser.render(text);
  return stripHighlightTags(html).replace(ID_ATTRIBUTES, '');
}

async function sameBlock(
  parser: IRenderMime.IMarkdownParser,
  [before, after]: readonly [string, string]
): Promise<boolean> {
  const [x, y] = await Promise.all([
    blockHtml(parser, before),
    blockHtml(parser, after)
  ]);
  return x === y;
}

/**
 * Render every changed top level block with JupyterLab's own markdown
 * parser, before and after, and compare with highlight tags removed. This
 * covers the few places where marked deviates from CommonMark. A parser
 * failure rejects, and the caller decides how to report it.
 */
export async function renderVerdict(
  parser: IRenderMime.IMarkdownParser | null,
  before: IAnalysis,
  after: IAnalysis
): Promise<RenderVerdict> {
  const pairs = changedBlocks(before, after);
  if (pairs === null) {
    return 'different';
  }
  if (!parser) {
    return 'unchecked';
  }
  for (const pair of pairs) {
    if (!(await sameBlock(parser, pair))) {
      return 'different';
    }
  }
  return 'same';
}
