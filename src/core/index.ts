export { alignRendered, mapRenderedRange } from './align';
export type { RenderedChar } from './align';
export { analyze } from './analyze';
export { blockContext, changedBlocks, definitionSources } from './blocks';
export type { IEdit } from './diff';
export { highlightMarkdown } from './excerpt';
export { linksOf } from './links';
export type { INoteLinkTarget } from './links';
export { studySheet } from './export';
export type { IStudyItem } from './export';
export { frontMatterLength, renderedOffset } from './frontmatter';
export type { IAnalysis, IHighlight } from './model';
export {
  DEFAULT_COLOR,
  DEFAULT_PALETTE,
  labelOf,
  paletteStylesheet,
  PATTERNS,
  resolveDefaultColor,
  sanitizePalette,
  toPaletteEntry
} from './palette';
export type { IPaletteEntry } from './palette';
export { planHighlight, wholeRange } from './plan/highlight';
export { planHighlightWithNote, planRecolorWithNote } from './plan/compound';
export { planSetNote } from './plan/note';
export { planRecolor } from './plan/recolor';
export { planDeleteDefinition, planRemove, planRemoveAt } from './plan/remove';
export type {
  ChangeKind,
  FailureReason,
  IPlanOptions,
  PlanResult
} from './plan/result';
export { overlaps } from './range';
export type { IRange } from './range';
export { MAX_ANALYZE_LENGTH, tryAnalyze } from './safe';
export {
  DEFAULT_NOTE_LABEL_PREFIX,
  isNoteLabel,
  MAX_NOTE_LABEL_LENGTH
} from './syntax';
export {
  COLOR_CLASS_PREFIX,
  HAS_NOTE_CLASS,
  MISSING_NOTE_CLASS,
  mayContainSyntax,
  renderSource,
  stripHighlightTags
} from './transform';
