export const CHESS_CORE_VERSION = '0.1.0';

// UCI commands & parser
export {
  buildUciCommand,
  go,
  isready,
  positionFen,
  positionStartpos,
  setoption,
  stop,
  uci,
  ucinewgame,
} from './uci/commands.js';
export { parseUciLine } from './uci/parser.js';
export type {
  GoOptions,
  UciInfoMessage,
  UciParsedMessage,
  UciScore,
  UciScoreBound,
  UciWdl,
} from './uci/types.js';

// Analysis: Win%, perspective normalization, ACPL
export { calculateAcpl } from './analysis/acpl.js';
export {
  formatWhiteScore,
  normalizeEvalToWhite,
} from './analysis/normalize.js';
export {
  cpToWinPct,
  MATE_CP_CAP,
  mateToWhiteWinPct,
  scoreToWhiteWinPct,
  WIN_PCT_K,
} from './analysis/winPct.js';
export type {
  AcplPlyInput,
  AcplResult,
  NormalizedEval,
  SideToMove,
  WhiteEvalInput,
} from './analysis/types.js';

// Chess rules & FEN validation
export {
  applyMove,
  getLegalDests,
  getPositionStatus,
  INITIAL_FEN,
  isPromotionMove,
  isValidStandardFen,
  validateFen,
} from './chess/rules.js';
export type {
  AppliedMove,
  Color,
  FenValidationResult,
  FileChar,
  MoveInput,
  PositionStatus,
  PromotionPiece,
  RankChar,
  Square,
} from './chess/types.js';

// Variation tree, annotations & PGN
export {
  formatNag,
  NAG_SYMBOLS,
  nagToSymbol,
  parseCommentAnnotations,
  parseNagToken,
  serializeCommentAnnotations,
  symbolToNag,
} from './tree/annotations.js';
export { PgnParseError, parsePgn, serializePgn } from './tree/pgn.js';
export { createTree, VariationTree } from './tree/variationTree.js';
export type {
  AnnotationColor,
  CalArrow,
  CslHighlight,
  NodeAnnotations,
  PgnParseResult,
  VariationNode,
} from './tree/types.js';

// Phase 2: Coach Play, adaptive Elo, threat detection & deterministic explainer
export {
  clampElo,
  computeAdaptiveSearchParams,
  selectAdaptiveMove,
} from './coach/adaptiveElo.js';
export type {
  AdaptiveMoveCandidate,
  AdaptiveSearchParams,
  OpponentPersona,
} from './coach/adaptiveElo.js';
export { CONVERSION_DRILLS } from './coach/conversionDrills.js';
export type { ConversionDrill } from './coach/conversionDrills.js';
export { explainMove } from './coach/explainer.js';
export type { MoveExplanation } from './coach/explainer.js';
export { flipFenTurnForThreat } from './coach/threat.js';

// Phase 3: Game Review classifier, accuracy, phase & clock coaching
export {
  calculateGameAccuracy,
  classifyMove,
  detectGamePhase,
  detectImpulseBlunder,
  estimatePerformanceRating,
  moveWinLossToAccuracy,
  parseClockMs,
} from './review/classifier.js';
export type {
  ClassifyMoveInput,
  GamePhase,
  MoveClassification,
} from './review/classifier.js';

// Phase 4: SRS, Woodpecker, Openings, Endgames, Studies & Board Vision
export {
  createInitialSrsCard,
  isSrsCardDue,
  scheduleSrsReview,
} from './training/srs.js';
export type { SrsCardState } from './training/srs.js';
export { computeWoodpeckerCycleStats } from './training/woodpecker.js';
export type {
  WoodpeckerAttempt,
  WoodpeckerCycleStats,
} from './training/woodpecker.js';
export {
  detectOpeningFromMoves,
  ECO_OPENINGS,
} from './training/openings.js';
export type { EcoOpeningEntry } from './training/openings.js';
export {
  ENDGAME_CURRICULUM,
  evaluateTablebaseGuard,
} from './training/endgames.js';
export type { EndgameDrillItem, TablebaseWdl } from './training/endgames.js';
export { PUBLIC_DOMAIN_STUDIES } from './training/studies.js';
export type { BookStudyItem } from './training/studies.js';
export {
  generateRandomSquare,
  isLightSquare,
  shortestKnightDistance,
} from './training/vision.js';
