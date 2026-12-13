import { Chess, castlingSide } from 'chessops/chess';
import { chessgroundDests } from 'chessops/compat';
import { INITIAL_FEN, makeFen, parseFen } from 'chessops/fen';
import { makeSanAndPlay } from 'chessops/san';
import type {
  Color as ChessopsColor,
  NormalMove,
  Role,
  Square as ChessopsSquare,
} from 'chessops/types';
import {
  kingCastlesTo,
  makeSquare,
  parseSquare,
  squareRank,
} from 'chessops/util';
import type {
  AppliedMove,
  Color,
  FenValidationResult,
  MoveInput,
  PositionStatus,
  PromotionPiece,
  Square,
} from './types.js';

export { INITIAL_FEN };

const PROMOTION_ROLES: Record<PromotionPiece, Role> = {
  q: 'queen',
  r: 'rook',
  b: 'bishop',
  n: 'knight',
};

function toDomainColor(color: ChessopsColor): Color {
  return color === 'white' ? 'w' : 'b';
}

function isPromotionPiece(value: unknown): value is PromotionPiece {
  return value === 'q' || value === 'r' || value === 'b' || value === 'n';
}

function parseStrictPosition(
  fen: string
): { ok: true; pos: Chess } | { ok: false; error: string } {
  if (typeof fen !== 'string') {
    return { ok: false, error: 'FEN must be a string' };
  }
  if (/[\r\n\0_]/.test(fen)) {
    return { ok: false, error: 'FEN contains invalid characters' };
  }
  const trimmed = fen.trim();
  if (!trimmed) {
    return { ok: false, error: 'FEN cannot be empty' };
  }
  const parts = trimmed.split(/\s+/);
  if (parts.length !== 6) {
    return {
      ok: false,
      error: `Standard FEN must have exactly 6 fields (received ${parts.length})`,
    };
  }
  const [boardPart, turnPart, _castlingPart, _epPart, halfmovePart, fullmovePart] =
    parts;
  if (!boardPart || /[\[\]~]/.test(boardPart)) {
    return { ok: false, error: 'Crazyhouse/variant board markers are not allowed' };
  }
  if (turnPart !== 'w' && turnPart !== 'b') {
    return { ok: false, error: `Invalid side to move: "${turnPart}"` };
  }
  if (!halfmovePart || !/^\d+$/.test(halfmovePart)) {
    return { ok: false, error: `Invalid halfmove clock: "${halfmovePart}"` };
  }
  if (!fullmovePart || !/^[1-9]\d*$/.test(fullmovePart)) {
    return { ok: false, error: `Invalid fullmove number: "${fullmovePart}"` };
  }

  const setupResult = parseFen(trimmed);
  if (setupResult.isErr) {
    return { ok: false, error: setupResult.error.message };
  }
  const posResult = Chess.fromSetup(setupResult.value);
  if (posResult.isErr) {
    return { ok: false, error: posResult.error.message };
  }
  return { ok: true, pos: posResult.value };
}

function computeStatus(pos: Chess): PositionStatus {
  const ctx = pos.ctx();
  const inCheck = pos.isCheck();
  const isCheckmate = pos.isCheckmate(ctx);
  const isStalemate = pos.isStalemate(ctx);
  const isInsufficientMaterial = pos.isInsufficientMaterial();
  const isFiftyMoveDraw = pos.halfmoves >= 100 && !isCheckmate;
  const isDraw = isStalemate || isInsufficientMaterial || isFiftyMoveDraw;
  const isGameOver = isCheckmate || isDraw;

  return {
    inCheck,
    isCheckmate,
    isStalemate,
    isInsufficientMaterial,
    isFiftyMoveDraw,
    isDraw,
    isGameOver,
    turn: toDomainColor(pos.turn),
  };
}

export function validateFen(fen: string): FenValidationResult {
  const parsed = parseStrictPosition(fen);
  if (!parsed.ok) {
    return { valid: false, error: parsed.error };
  }
  return { valid: true };
}

export function isValidStandardFen(fen: string): boolean {
  return validateFen(fen).valid;
}

export function getPositionStatus(fen: string): PositionStatus | null {
  const parsed = parseStrictPosition(fen);
  if (!parsed.ok) {
    return null;
  }
  return computeStatus(parsed.pos);
}

export function getLegalDests(fen: string): Map<Square, Square[]> {
  const parsed = parseStrictPosition(fen);
  if (!parsed.ok) {
    return new Map();
  }
  const rawDests = chessgroundDests(parsed.pos);
  const result = new Map<Square, Square[]>();
  for (const [orig, dests] of rawDests.entries()) {
    result.set(orig as Square, dests as Square[]);
  }
  return result;
}

export function isPromotionMove(
  fen: string,
  from: Square,
  to: Square
): boolean {
  const parsed = parseStrictPosition(fen);
  if (!parsed.ok) {
    return false;
  }
  const fromSq: ChessopsSquare | undefined = parseSquare(from);
  const toSq: ChessopsSquare | undefined = parseSquare(to);
  if (fromSq === undefined || toSq === undefined) {
    return false;
  }
  const { pos } = parsed;
  const piece = pos.board.get(fromSq);
  if (!piece || piece.color !== pos.turn || piece.role !== 'pawn') {
    return false;
  }
  const promotionRank = pos.turn === 'white' ? 7 : 0;
  if (squareRank(toSq) !== promotionRank) {
    return false;
  }
  return pos.dests(fromSq).has(toSq);
}

export function applyMove(fen: string, move: MoveInput): AppliedMove | null {
  const parsed = parseStrictPosition(fen);
  if (!parsed.ok) {
    return null;
  }
  const fromSq: ChessopsSquare | undefined = parseSquare(move.from);
  const toSq: ChessopsSquare | undefined = parseSquare(move.to);
  if (fromSq === undefined || toSq === undefined) {
    return null;
  }

  let promotionRole: Role | undefined;
  if (move.promotion !== undefined) {
    if (!isPromotionPiece(move.promotion)) {
      return null;
    }
    promotionRole = PROMOTION_ROLES[move.promotion];
  }

  const rawMove: NormalMove = {
    from: fromSq,
    to: toSq,
    ...(promotionRole ? { promotion: promotionRole } : {}),
  };

  const { pos } = parsed;
  if (!pos.isLegal(rawMove)) {
    return null;
  }

  const side = castlingSide(pos, rawMove);
  const normalizedToSq = side ? kingCastlesTo(pos.turn, side) : toSq;
  const normalizedTo = makeSquare(normalizedToSq) as Square;

  const san = makeSanAndPlay(pos, rawMove);
  const nextFen = makeFen(pos.toSetup());
  const status = computeStatus(pos);
  const uci = `${move.from}${normalizedTo}${move.promotion ?? ''}`;

  return {
    fen: nextFen,
    san,
    uci,
    from: move.from,
    to: normalizedTo,
    ...(move.promotion ? { promotion: move.promotion } : {}),
    inCheck: status.inCheck,
    isCheckmate: status.isCheckmate,
    isStalemate: status.isStalemate,
    isDraw: status.isDraw,
    turn: status.turn,
  };
}
