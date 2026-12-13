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
