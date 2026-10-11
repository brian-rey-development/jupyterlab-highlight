/*
 * micromark is superlinear in a handful of ways. Constructs that close a
 * container or a setext heading splice the whole event list, a closing
 * bracket without an opener rescans everything before it, a paragraph with
 * thousands of lazy lines rescans itself, and an unclosed `<?` or `*` is
 * retried against everything that follows, and so is a bracket opener that
 * never closes. The cost of each is roughly
 * (how many) x (how long the document is), so it is bounded before
 * parsing with counters per blank line separated run and per document, plus
 * one budget for the constructs that splice. Fences are deliberately not
 * tracked, because code that looks dense is cheaper to refuse than a
 * frozen editor is to explain. Everything here is one linear pass.
 */
export const LIMITS = {
  containerDepth: 100,
  runLazy: 2_500,
  runEmphasis: 5_000,
  docEmphasis: 8_000,
  runDeclarations: 300,
  docDeclarations: 600,
  runTags: 3_000,
  docTags: 6_000,
  runTicks: 8_000,
  docTicks: 12_000,
  docClosers: 3_000,
  runBracketSpan: 8_000,
  runStrayWork: 10_000_000,
  spliceWork: 120_000_000
} as const;

export const SPLICE_WEIGHT = { quote: 5, setext: 5, list: 2 } as const;

interface ICounts {
  lazy: number;
  emphasis: number;
  declarations: number;
  tags: number;
  ticks: number;
  closers: number;
  chars: number;
  depth: number;
  openFrom: number;
  span: number;
  strayWork: number;
}

type Counter = keyof ICounts;
type Caps = ReadonlyArray<readonly [Counter, number]>;

const LINE_BREAK = /\r\n|\r|\n/;
const BLANK_LINE = /^[ \t]*$/;
const UNDERLINE = /^ {0,3}(?:=+|-+)[ \t]*$/;
const LABEL_HEAD = /^ {0,3}\[[^\]]*\]:/;
const MARKER = /([ \t]*)(>|[-+*](?=[ \t])|\d{1,9}[.)](?=[ \t]))/y;
const EMPHASIS = new Set(['*', '_', '~']);
const DECLARATION_START = new Set(['?', '!']);
const TAG_START = /[A-Za-z/]/;
const QUOTE = '>';
const TICK = '`';
const ANGLE = '<';
const CLOSER = ']';
const OPENER = '[';
const ESCAPE = '\\';
const ORDINAL = /\d/g;

const RUN_CAPS: Caps = [
  ['lazy', LIMITS.runLazy],
  ['emphasis', LIMITS.runEmphasis],
  ['declarations', LIMITS.runDeclarations],
  ['tags', LIMITS.runTags],
  ['ticks', LIMITS.runTicks],
  ['span', LIMITS.runBracketSpan],
  ['strayWork', LIMITS.runStrayWork]
];

const DOC_CAPS: Caps = [
  ['emphasis', LIMITS.docEmphasis],
  ['declarations', LIMITS.docDeclarations],
  ['tags', LIMITS.docTags],
  ['ticks', LIMITS.docTicks],
  ['closers', LIMITS.docClosers]
];

function emptyCounts(): ICounts {
  return {
    lazy: 0,
    emphasis: 0,
    declarations: 0,
    tags: 0,
    ticks: 0,
    closers: 0,
    chars: 0,
    depth: 0,
    openFrom: 0,
    span: 0,
    strayWork: 0
  };
}

function tallyAngle(line: string, at: number, counts: ICounts): void {
  const next = line[at + 1] ?? '';
  if (DECLARATION_START.has(next)) {
    counts.declarations += 1;
  } else if (TAG_START.test(next)) {
    counts.tags += 1;
  }
}

function tallyBracket(char: string, offset: number, counts: ICounts): void {
  if (char === OPENER) {
    counts.openFrom = counts.depth === 0 ? offset : counts.openFrom;
    counts.depth += 1;
  } else if (counts.depth > 0) {
    counts.depth -= 1;
  } else {
    counts.strayWork += offset;
  }
}

function tallyChar(line: string, at: number, base: number, c: ICounts): void {
  const char = line[at];
  if (EMPHASIS.has(char)) {
    c.emphasis += 1;
  } else if (char === ANGLE) {
    tallyAngle(line, at, c);
  } else if (char === TICK) {
    c.ticks += 1;
  } else if (char === CLOSER) {
    c.closers += 1;
  }
  if ((char === OPENER || char === CLOSER) && line[at - 1] !== ESCAPE) {
    tallyBracket(char, base + at, c);
  }
}

function tally(line: string, counts: ICounts): void {
  const labelled = LABEL_HEAD.test(line);
  const base = counts.chars;
  for (let at = 0; at < line.length; at += 1) {
    tallyChar(line, at, base, counts);
  }
  counts.chars += line.length + 1;
  counts.span = counts.depth > 0 ? counts.chars - counts.openFrom : 0;
  counts.closers -= labelled ? 1 : 0;
}

function merge(total: ICounts, run: ICounts): void {
  for (const [name] of DOC_CAPS) {
    total[name] += run[name];
  }
}

function overRun(run: ICounts): boolean {
  return RUN_CAPS.some(([name, cap]) => run[name] > cap);
}

function overDocument(total: ICounts, run: ICounts): boolean {
  return DOC_CAPS.some(([name, cap]) => total[name] + run[name] > cap);
}

interface IPrefix {
  readonly shape: string;
  readonly markers: readonly string[];
}

function prefixOf(line: string): IPrefix {
  const markers: string[] = [];
  let shape = '';
  MARKER.lastIndex = 0;
  for (let hit = MARKER.exec(line); hit; hit = MARKER.exec(line)) {
    if (markers.length > LIMITS.containerDepth) {
      break;
    }
    const marker = hit[2].replace(ORDINAL, '0');
    markers.push(marker);
    shape += `${hit[1].length}${marker}`;
  }
  return { shape, markers };
}

function weightOf(marker: string): number {
  return marker === QUOTE ? SPLICE_WEIGHT.quote : SPLICE_WEIGHT.list;
}

/*
 * Containers that open on a line, and so close again later. A line that
 * repeats the previous prefix only opens what sits under its new list
 * item, which is why a long list or one long quote stays free.
 */
function opened(prefix: IPrefix, previous: string): number {
  const item = prefix.markers.findIndex(marker => marker !== QUOTE);
  const repeated = prefix.shape === previous;
  const underItem = item < 0 ? [] : prefix.markers.slice(item + 1);
  const fresh = repeated ? underItem : prefix.markers;
  return fresh.reduce((sum, marker) => sum + weightOf(marker), 0);
}

/** A blank line closes quotes but lets a loose list go on. */
function afterBlank(shape: string): string {
  const quote = shape.indexOf(QUOTE);
  return quote < 0 ? shape : shape.slice(0, quote);
}

interface IWalk {
  counts: ICounts;
  total: ICounts;
  shape: string;
  work: number;
  container: boolean;
}

function noteLazy(line: string, markers: number, state: IWalk): void {
  if (markers > 0 || LABEL_HEAD.test(line)) {
    state.container = true;
  } else if (state.container) {
    state.counts.lazy += 1;
  }
}

function endRun(state: IWalk): void {
  merge(state.total, state.counts);
  state.counts = emptyCounts();
  state.shape = afterBlank(state.shape);
  state.container = false;
}

function visit(line: string, state: IWalk): boolean {
  if (BLANK_LINE.test(line)) {
    endRun(state);
    return false;
  }
  const prefix = prefixOf(line);
  if (prefix.markers.length > LIMITS.containerDepth) {
    return true;
  }
  state.work += opened(prefix, state.shape);
  state.work += UNDERLINE.test(line) ? SPLICE_WEIGHT.setext : 0;
  state.shape = prefix.shape;
  noteLazy(line, prefix.markers.length, state);
  tally(line, state.counts);
  return overRun(state.counts) || overDocument(state.total, state.counts);
}

/** True when parsing `source` could take long enough to freeze the UI. */
export function isTooCostly(source: string): boolean {
  const state: IWalk = {
    counts: emptyCounts(),
    total: emptyCounts(),
    shape: '',
    work: 0,
    container: false
  };
  for (const line of source.split(LINE_BREAK)) {
    if (visit(line, state)) {
      return true;
    }
  }
  return state.work * source.length > LIMITS.spliceWork;
}
