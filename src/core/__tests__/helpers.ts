import { removeMath, replaceMath } from '@jupyterlab/rendermime/lib/latex.js';
import { Marked } from 'marked';
import { micromark } from 'micromark';
import { gfm, gfmHtml } from 'micromark-extension-gfm';
import { marked as marked4 } from 'marked4';
import { analyze } from '../analyze';
import type { IAnalysis } from '../model';
import type { IPlanOptions, PlanResult } from '../plan/result';
import type { IRange } from '../range';
import { renderSource } from '../transform';

export const OPTIONS: IPlanOptions = {
  defaultColor: 'yellow',
  notePrefix: 'hl-'
};

const OPAQUE_PLACEHOLDER = '\u0001';
const markedLatest = new Marked({ gfm: true });

export type Renderer = (markdown: string) => string;

/*
 * marked derives heading ids from raw inline HTML, but JupyterLab replaces
 * every heading id with one computed from the rendered textContent
 * (`headerAnchors` in @jupyterlab/rendermime), so they are not compared.
 */
const HEADING_ID = /(<h[1-6]) id="[^"]*"/g;

function parseSync(parser: Marked, text: string): string {
  const html = parser.parse(text, { async: false });
  if (typeof html !== 'string') {
    throw new Error('marked returned a promise for a synchronous parse');
  }
  return html;
}

/** Markdown to HTML the way JupyterLab does it (math out, marked, math back). */
function pipeline(parse: (text: string) => string): Renderer {
  return markdown => {
    const parts = removeMath(markdown);
    return replaceMath(parse(parts.text), parts.math).replace(HEADING_ID, '$1');
  };
}

export const RENDERERS: ReadonlyArray<[string, Renderer]> = [
  [
    'marked 17 (JupyterLab 4.6)',
    pipeline(text => parseSync(markedLatest, text))
  ],
  [
    'marked 4 (JupyterLab 4.0)',
    pipeline(text => marked4.parse(text, { gfm: true }))
  ]
];

export function visibleString(analysis: IAnalysis): string {
  return analysis.visible
    .map(t => (t.kind === 'char' ? t.char : OPAQUE_PLACEHOLDER))
    .join('');
}

/** Source range of the n-th occurrence of `text` in the rendered text. */
export function select(source: string, text: string, occurrence = 0): IRange {
  const analysis = analyze(source);
  const visible = visibleString(analysis);
  const escaped = text
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\s+/g, '\\s+');
  const found = [...visible.matchAll(new RegExp(escaped, 'g'))][occurrence];
  if (found?.index === undefined) {
    throw new Error(
      `"${text}" (#${occurrence}) not visible in ${JSON.stringify(visible)}`
    );
  }
  const first = analysis.visible[found.index];
  const last = analysis.visible[found.index + found[0].length - 1];
  return { start: first.start, end: last.end };
}

export function expectOk(result: PlanResult): string {
  if (!result.ok) {
    throw new Error(`plan failed: ${result.reason}`);
  }
  return result.source;
}

export function renderHighlighted(source: string, render: Renderer): string {
  return render(renderSource(analyze(source)));
}

export function stripMarks(html: string): string {
  return html.replace(/<mark class="[^"]*">/g, '').replace(/<\/mark>/g, '');
}

function decode(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** Text inside each `<mark>` of rendered HTML, whitespace collapsed. */
export function markTexts(html: string): string[] {
  return [...html.matchAll(/<mark class="[^"]*">([\s\S]*?)<\/mark>/g)].map(m =>
    decode(m[1]).replace(/\s+/g, ' ').trim()
  );
}

function tagSequence(html: string): string {
  const tags = [...html.matchAll(/<(\/?[a-z0-9]+)/g)].map(m => m[1]).join(' ');
  return `${tags}|${decode(html).replace(/\s+/g, '')}`;
}

/**
 * True when marked renders `source` with the same element structure as a
 * CommonMark parser. Only for documents where they disagree can an edit
 * that is proven safe for CommonMark still render differently in
 * JupyterLab, which the runtime check then refuses.
 */
export function isPortable(source: string): boolean {
  const reference = tagSequence(
    micromark(source, { extensions: [gfm()], htmlExtensions: [gfmHtml()] })
  );
  return RENDERERS.every(
    ([, render]) => tagSequence(render(source)) === reference
  );
}
