export { alignRendered, mapRenderedRange } from './align';
export type { MappingFailure, RenderedChar } from './align';
export { analyze } from './analyze';
export { changedBlocks } from './blocks';
export { applyEdits, diffText } from './diff';
export type { IEdit } from './diff';
export { studySheet } from './export';
export type { IStudyItem, IStudySheet } from './export';
export { frontMatterLength, renderedOffset } from './frontmatter';
export type {
  IAnalysis,
  IContainer,
  IHighlight,
  INoteDefinition,
  INoteLink,
  IVisibleToken
} from './model';
export {
  neutralizeDefinitions,
  normalizeNote,
  serializeDefinition
} from './notes';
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
export type { IPaletteEntry, Pattern } from './palette';
export { planHighlight, wholeRange } from './plan/highlight';
export {
  planHighlightWithNote,
  planRecolorWithNote,
  planRemoveNote,
  planSetNote
} from './plan/note';
export { planRecolor } from './plan/recolor';
export { planDeleteDefinition, planRemove, planRemoveAt } from './plan/remove';
export type {
  ChangeKind,
  FailureReason,
  IChange,
  IPlanOptions,
  PlanResult
} from './plan/result';
export { overlaps } from './range';
export type { IRange } from './range';
export { MAX_ANALYZE_LENGTH, tryAnalyze } from './safe';
export { structureSignature } from './signature';
export { DEFAULT_NOTE_LABEL_PREFIX, isNoteLabel } from './syntax';
export {
  COLOR_CLASS_PREFIX,
  DEFAULT_COLOR_CLASS,
  HAS_NOTE_CLASS,
  MARK_CLASS,
  MISSING_NOTE_CLASS,
  mayContainSyntax,
  renderSource,
  stripHighlightTags
} from './transform';
