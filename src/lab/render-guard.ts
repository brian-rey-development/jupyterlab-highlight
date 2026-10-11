import { removeMath } from '@jupyterlab/rendermime';
import type { IRenderMime } from '@jupyterlab/rendermime-interfaces';
import {
  changedBlocks,
  definitionSources,
  IAnalysis,
  renderSource,
  stripHighlightTags,
  tryAnalyze
} from '../core';

const ID_ATTRIBUTES = / (?:id|data-jupyter-id)="[^"]*"/g;
const LINE_BREAK = '\n';

/** Sources up to this length are compared as whole documents. */
export const WHOLE_DOCUMENT_LIMIT = 20_000;
/** Above it, at most this many changed blocks are rendered with context. */
export const MAX_WINDOWED_BLOCKS = 32;

/**
 * `unchecked` means the application has no markdown parser, so the check
 * cannot run. The core already proves equivalence for CommonMark, which is
 * why an edit is still allowed then.
 */
export type RenderVerdict = 'same' | 'different' | 'unchecked';

type Parser = IRenderMime.IMarkdownParser;

async function htmlOf(
  parser: Parser,
  markdown: string,
  known: IAnalysis | null = tryAnalyze(markdown)
): Promise<string> {
  const { text } = removeMath(known ? renderSource(known) : markdown);
  const html = await parser.render(text);
  return stripHighlightTags(html).replace(ID_ATTRIBUTES, '');
}

async function sameRendering(
  parser: Parser,
  [before, after]: readonly [string, string],
  known: readonly [IAnalysis, IAnalysis] | null = null
): Promise<boolean> {
  const [x, y] = await Promise.all([
    htmlOf(parser, before, known?.[0]),
    htmlOf(parser, after, known?.[1])
  ]);
  return x === y;
}

function withDefinitions(analysis: IAnalysis, block: string): string {
  const prefix = definitionSources(analysis).join(LINE_BREAK);
  return `${prefix}${LINE_BREAK}${LINE_BREAK}${block}`;
}

function sameDefinitions(before: IAnalysis, after: IAnalysis): boolean {
  const [a, b] = [definitionSources(before), definitionSources(after)];
  return a.length === b.length && a.every((text, i) => text === b[i]);
}

async function windowedVerdict(
  parser: Parser,
  [before, after]: readonly [IAnalysis, IAnalysis],
  pairs: ReadonlyArray<readonly [string, string]>
): Promise<RenderVerdict> {
  if (pairs.length > MAX_WINDOWED_BLOCKS || !sameDefinitions(before, after)) {
    return 'different';
  }
  for (const [x, y] of pairs) {
    const pair: [string, string] = [
      withDefinitions(before, x),
      withDefinitions(after, y)
    ];
    if (!(await sameRendering(parser, pair))) {
      return 'different';
    }
  }
  return 'same';
}

async function wholeVerdict(
  parser: Parser,
  before: IAnalysis,
  after: IAnalysis
): Promise<RenderVerdict> {
  const pair: [string, string] = [before.source, after.source];
  const same = await sameRendering(parser, pair, [before, after]);
  return same ? 'same' : 'different';
}

function isWhole(before: IAnalysis, after: IAnalysis): boolean {
  return (
    before.source.length <= WHOLE_DOCUMENT_LIMIT &&
    after.source.length <= WHOLE_DOCUMENT_LIMIT
  );
}

/**
 * Render the edit with JupyterLab's own markdown parser, before and after,
 * and compare with highlight tags removed. This covers the places where
 * marked deviates from CommonMark. Small documents are compared whole,
 * because marked resolves some constructs from context (a later link
 * definition, an indented line after a definition). Large ones render
 * each changed block with its neighbours and the definitions of the
 * document, and refuse when there are too many of them. A parser failure
 * rejects, and the caller decides how to report it.
 */
export async function renderVerdict(
  parser: Parser | null,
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
  return isWhole(before, after)
    ? wholeVerdict(parser, before, after)
    : windowedVerdict(parser, [before, after], pairs);
}
