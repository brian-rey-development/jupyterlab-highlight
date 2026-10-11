const OPEN = '<';
const CLOSE = '>';
const COMMENT_OPEN = '<!--';
const COMMENT_CLOSE = '-->';
/* The sanitizer drops these tags together with their content (sanitize-html
   `nonTextTags`). A template is dropped too, but its text is kept. */
export const HIDDEN_ELEMENT = /^<(script|style)(?=[\s/>])/i;
const TAG_START = /[A-Za-z/!?]/;
const QUOTES = new Set(['"', "'"]);

function commentEnd(html: string, at: number): number {
  const close = html.indexOf(COMMENT_CLOSE, at + COMMENT_OPEN.length);
  return close < 0 ? html.length : close + COMMENT_CLOSE.length;
}

function hiddenElementEnd(
  html: string,
  lower: string,
  at: number,
  name: string
): number {
  const close = lower.indexOf(`</${name.toLowerCase()}`, at);
  const end = close < 0 ? -1 : html.indexOf(CLOSE, close);
  return end < 0 ? html.length : end + 1;
}

function tagEnd(html: string, at: number): number {
  let quote: string | null = null;
  for (let i = at + 1; i < html.length; i += 1) {
    const char = html[i];
    if (quote !== null) {
      quote = char === quote ? null : quote;
    } else if (QUOTES.has(char)) {
      quote = char;
    } else if (char === CLOSE) {
      return i + 1;
    }
  }
  return html.length;
}

/** End of the markup starting at `at`, or `at` when it is plain text. */
function markupEnd(html: string, lower: string, at: number): number {
  if (html.startsWith(COMMENT_OPEN, at)) {
    return commentEnd(html, at);
  }
  const hidden = HIDDEN_ELEMENT.exec(html.slice(at, at + 16));
  if (hidden) {
    return hiddenElementEnd(html, lower, at, hidden[1]);
  }
  return TAG_START.test(html[at + 1] ?? '') ? tagEnd(html, at) : at;
}

/**
 * Indices of the characters of a raw HTML value that a reader sees as
 * text: everything except tags, comments and the content of elements that
 * browsers never display (scripts, styles, templates).
 */
export function htmlTextIndices(html: string): number[] {
  const indices: number[] = [];
  const lower = html.replace(/[A-Z]/g, char => char.toLowerCase());
  let at = 0;
  while (at < html.length) {
    const end = html[at] === OPEN ? markupEnd(html, lower, at) : at;
    if (end > at) {
      at = end;
    } else {
      indices.push(at);
      at += 1;
    }
  }
  return indices;
}
